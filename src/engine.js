// Herzstück: Runden, Snapshots, Zuteilung und sichere Auszahlung.
import { randomInt } from 'node:crypto';
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SendTransactionError,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import { assertNetwork } from './config.js';
import { planCreatorFeeClaim } from './creator-fees.js';
import { loadMintInfo, takeSnapshot } from './snapshot.js';
import { allocate, computePot, computeWeights, selectPayouts } from './rewards.js';
import { loadState, saveState, statePath } from './store.js';
import { applyHistory, loadPayoutHistory, memoInstruction, payoutMemo } from './history.js';
import { base58, chunk, decimalToRaw, formatSol, log, sumBig } from './util.js';

const MAX_ROUND_HISTORY = 100;
const MAX_WALLET_PAYOUTS = 20;
const MAX_EXCLUDED_SHOWN = 20;
const FEE_MARGIN = 100_000n; // 0.0001 SOL Puffer für die Transaktionsgebühr
const PAYER_MIN_LAMPORTS = 1_000_000n; // darunter zahlt der Creator die Gebühr fürs Abholen (Konto-Mindestbestand + Gebühr)

/** restore=false: Verlauf nicht sofort aus der Kette laden (index.js macht das nach dem Start der Webseite). */
export async function createEngine(cfg, { restore = true } = {}) {
  const connection = new Connection(cfg.rpcUrl, 'confirmed');
  await assertNetwork(connection, cfg);
  const mintInfo = await loadMintInfo(connection, cfg.mint);
  const engine = new RewardEngine(cfg, connection, mintInfo);
  if (restore) await engine.restoreFromChainIfEmpty();
  log(
    `Netz: ${cfg.cluster} | Token: ${cfg.tokenSymbol} ${cfg.mint.toBase58()} ` +
      `(${mintInfo.programId.toBase58().startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'}, ${mintInfo.decimals} Dezimalstellen)`,
  );
  log(`Auszahl-Wallet: ${cfg.rewardWallet.toBase58()}${cfg.dryRun ? ' | TESTLAUF: es wird nichts gesendet' : ''}`);
  if (cfg.creatorKeypair && cfg.claimCreatorFees) {
    log(`Creator-Wallet: ${cfg.creatorKeypair.publicKey.toBase58()} | Creator-Fees werden jede Runde abgeholt und weitergeleitet`);
  }
  return engine;
}

export class RewardEngine {
  constructor(cfg, connection, mintInfo) {
    this.cfg = cfg;
    this.connection = connection;
    this.mintInfo = mintInfo;
    this.file = statePath(cfg.dataDir);
    this.state = loadState(this.file, cfg.mint.toBase58(), cfg.cluster);
    this.minBalanceRaw = decimalToRaw(cfg.minTokenBalance, mintInfo.decimals);
  }

  save() {
    if (!this.cfg.dryRun) saveState(this.file, this.state);
  }

  wallet(owner) {
    return (this.state.wallets[owner] ??= { owed: '0', paid: '0', lastWeight: '0', payouts: [] });
  }

  owedTotal() {
    return sumBig(Object.values(this.state.wallets).map((w) => w.owed));
  }

  isFresh() {
    const s = this.state;
    return !s.round && !s.rounds.length && !s.totals.payoutTxs && !s.pendingBatches.length && !Object.keys(s.wallets).length;
  }

  /**
   * Leerer Zustand (z. B. nach Neustart beim Gratis-Hoster): frühere Auszahlungen aus der Blockchain lesen.
   * Angesparte Kleinstbeträge stehen nicht in der Kette; sie bleiben in der Wallet und fließen in den nächsten Topf.
   */
  async restoreFromChainIfEmpty() {
    if (!this.isFresh()) return null;
    try {
      log('Kein gespeicherter Verlauf gefunden, lese frühere Auszahlungen aus der Blockchain …');
      const payouts = await loadPayoutHistory(this.connection, {
        rewardWallet: this.cfg.rewardWallet.toBase58(),
        mint: this.cfg.mint.toBase58(),
        onProgress: (n, of) => of > 50 && n % 100 === 0 && log(`  … ${n} von ${of} Transaktionen`),
      });
      if (!payouts.length) {
        log('Keine früheren Auszahlungen gefunden: Start bei Runde 1.');
        return null;
      }
      if (!this.isFresh()) return null;
      const res = applyHistory(this.state, payouts, { maxRounds: MAX_ROUND_HISTORY, maxWalletPayouts: MAX_WALLET_PAYOUTS });
      this.save();
      log(`Verlauf wiederhergestellt: ${res.rounds} Runden, ${res.txs} Transaktionen, ${formatSol(res.total)} SOL. Weiter mit Runde ${res.lastRoundId + 1}.`);
      return res;
    } catch (err) {
      log('Verlauf konnte nicht aus der Blockchain gelesen werden:', String(err?.message ?? err).split('\n')[0]);
      return null;
    }
  }

  // ---------- Runden ----------

  startRound(now = Date.now()) {
    const len = this.cfg.roundMinutes * 60_000;
    const window = Math.max(1, len - 5_000);
    const planned = Array.from({ length: this.cfg.snapshotsPerRound }, () => now + randomInt(0, window)).sort(
      (a, b) => a - b,
    );
    this.state.round = {
      id: (this.state.rounds[0]?.id ?? 0) + 1,
      startedAt: now,
      endsAt: now + len,
      plannedSnapshots: planned, // geheim: wird nie über die Webseite gezeigt
      nextSnapshotIdx: 0,
      snapshots: [],
    };
    this.save();
    log(`Runde ${this.state.round.id} gestartet, endet ${new Date(now + len).toLocaleString()}`);
  }

  async snapshot() {
    const snap = await takeSnapshot(this.connection, this.cfg.mint, this.mintInfo.programId, {
      exclude: this.cfg.exclude,
      excludeOffCurve: this.cfg.excludeOffCurve,
    });
    const round = this.state.round;
    round.snapshots.push({ ts: snap.ts, balances: snap.balances });
    this.state.lastSnapshot = {
      ts: snap.ts,
      holders: snap.holders,
      totalBalance: snap.totalBalance,
      tokenAccounts: snap.tokenAccounts,
      excluded: Object.entries(snap.excluded)
        .sort((a, b) => (BigInt(b[1].amount) > BigInt(a[1].amount) ? 1 : -1))
        .slice(0, MAX_EXCLUDED_SHOWN)
        .map(([owner, v]) => ({ owner, ...v })),
    };
    this.save();
    log(
      `Snapshot ${round.snapshots.length}/${this.cfg.snapshotsPerRound} (Runde ${round.id}): ` +
        `${snap.holders} Holder, ${Object.keys(snap.excluded).length} ausgeschlossen`,
    );
    return snap;
  }

  /** Ein Schritt des Zeitplans. Gibt zurück, wie lange bis zum nächsten Schritt gewartet wird (ms). */
  async tick() {
    if (this.state.pendingBatches.length) await this.resolvePending();
    if (!this.state.round) this.startRound();

    const r = this.state.round;
    if (r.nextSnapshotIdx < r.plannedSnapshots.length && r.plannedSnapshots[r.nextSnapshotIdx] <= Date.now()) {
      await this.snapshot();
      // Verpasste Termine (z. B. nach einem Neustart) zählen als erledigt.
      while (r.nextSnapshotIdx < r.plannedSnapshots.length && r.plannedSnapshots[r.nextSnapshotIdx] <= Date.now()) {
        r.nextSnapshotIdx++;
      }
      this.save();
    }

    if (Date.now() >= r.endsAt) {
      await this.finishRound();
      this.startRound();
    }

    const cur = this.state.round;
    const next = Math.min(cur.plannedSnapshots[cur.nextSnapshotIdx] ?? Infinity, cur.endsAt);
    return Math.max(1_000, Math.min(next - Date.now(), 60_000));
  }

  /** Rundenende: Topf berechnen, anteilig zuteilen, auszahlen. */
  async finishRound() {
    const { cfg, state } = this;
    const round = state.round;
    if (!round.snapshots.length) await this.snapshot();

    const weights = computeWeights(round.snapshots, cfg.weightMode, this.minBalanceRaw);
    // Erst die Creator-Fees in die Auszahl-Wallet holen, dann den Topf berechnen.
    const claimPreview = await this.collectCreatorFees();
    const balance = BigInt(await this.connection.getBalance(cfg.rewardWallet, 'confirmed')) + claimPreview;
    const owedBefore = this.owedTotal();
    const { available, pot } = computePot({
      balance,
      reserve: cfg.reserveLamports,
      owedTotal: owedBefore,
      percent: cfg.distributePercent,
    });
    const { shares, totalWeight, dust } = allocate(pot, weights);
    const allocated = pot - dust;

    log(
      `Runde ${round.id} Ende: Wallet ${formatSol(balance)} SOL, verfügbar ${formatSol(available)} SOL, ` +
        `Topf ${formatSol(allocated)} SOL an ${shares.size} von ${weights.size} Holdern`,
    );

    if (cfg.dryRun) {
      await this.previewPayout(shares);
      state.round = null;
      return { roundId: round.id, allocated, holders: weights.size, shares };
    }

    for (const [owner, w] of Object.entries(state.wallets)) w.lastWeight = (weights.get(owner) ?? 0n).toString();
    for (const [owner, share] of shares) {
      const w = this.wallet(owner);
      w.owed = (BigInt(w.owed) + share).toString();
      w.lastWeight = weights.get(owner).toString();
    }

    state.rounds.unshift({
      id: round.id,
      startedAt: round.startedAt,
      endedAt: Date.now(),
      potLamports: allocated.toString(),
      holders: weights.size,
      totalWeight: totalWeight.toString(),
      snapshots: round.snapshots.length,
      paidLamports: '0',
      paidWallets: 0,
      txs: [],
    });
    state.rounds.length = Math.min(state.rounds.length, MAX_ROUND_HISTORY);
    state.totals.rounds += 1;
    state.round = null; // vor der Auszahlung speichern: ein Absturz teilt nie doppelt zu
    this.save();

    await this.payout(round.id);
    return { roundId: round.id, allocated, holders: weights.size, shares };
  }

  // ---------- Creator-Fees ----------

  /**
   * Holt die pump.fun-Creator-Fees ab und leitet sie in derselben Transaktion an die Auszahl-Wallet.
   * Fehler halten die Runde nie auf: dann wird eben in der nächsten Runde abgeholt.
   * @returns {Promise<bigint>} im Testlauf der Betrag, der abgeholt würde (für die Vorschau), sonst 0n
   */
  async collectCreatorFees() {
    const { cfg, connection } = this;
    if (!cfg.claimCreatorFees || !cfg.rewardKeypair) return 0n;
    const reward = cfg.rewardKeypair;
    const creator = cfg.creatorKeypair ?? reward; // ohne Creator-Schlüssel: nur wenn die Auszahl-Wallet selbst der Creator ist
    const firstLine = (err) => String(err?.message ?? err).split('\n')[0];

    let plan;
    let payer = reward;
    try {
      // Eine frische Auszahl-Wallet hat noch kein SOL für die Gebühr: dann zahlt der Creator die erste Abholung.
      if (!creator.publicKey.equals(reward.publicKey)) {
        const rewardLamports = BigInt(await connection.getBalance(reward.publicKey, 'confirmed'));
        if (rewardLamports < PAYER_MIN_LAMPORTS) payer = creator;
      }
      plan = await planCreatorFeeClaim(connection, {
        mint: cfg.mint,
        creator: creator.publicKey,
        rewardWallet: reward.publicKey,
        payer: payer.publicKey,
      });
    } catch (err) {
      log(`Creator-Fees: Prüfung fehlgeschlagen (${firstLine(err)}).`);
      return 0n;
    }
    if (plan.skip) {
      // Gleichen Grund nur einmal melden, nicht jede Runde.
      if (this.creatorFeeNote !== plan.skip) log(`Creator-Fees werden nicht automatisch abgeholt: ${plan.skip}`);
      this.creatorFeeNote = plan.skip;
      return 0n;
    }
    this.creatorFeeNote = null;
    if (!plan.amount) return 0n;

    const parts = [plan.bondingCurve && `Bonding Curve ${formatSol(plan.bondingCurve)}`, plan.pumpSwap && `PumpSwap ${formatSol(plan.pumpSwap)}`]
      .filter(Boolean)
      .join(', ');
    const signers = [payer];
    if (plan.creatorSigns && !creator.publicKey.equals(payer.publicKey)) signers.push(creator);
    const instructions = [ComputeBudgetProgram.setComputeUnitLimit({ units: 150_000 })];
    if (cfg.priorityFeeMicroLamports > 0) {
      instructions.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: cfg.priorityFeeMicroLamports }));
    }
    instructions.push(...plan.instructions);

    try {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      const message = new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions }).compileToV0Message();
      const tx = new VersionedTransaction(message);
      tx.sign(signers);

      if (cfg.dryRun) {
        const sim = await connection.simulateTransaction(tx, { commitment: 'confirmed' });
        if (sim.value.err) {
          const hint =
            sim.value.err === 'AccountNotFound' || JSON.stringify(sim.value.err).includes('InsufficientFunds')
              ? ' (für die Gebühr braucht die Auszahl- oder die Creator-Wallet ca. 0,002 SOL)'
              : '';
          log(`TESTLAUF: Abholen der Creator-Fees würde scheitern: ${JSON.stringify(sim.value.err)}${hint}`);
          for (const l of (sim.value.logs ?? []).slice(-4)) log(`   ${l}`);
          return 0n;
        }
        log(`TESTLAUF: würde ${formatSol(plan.amount)} SOL Creator-Fees abholen (${parts}) und in den Topf legen.`);
        return plan.amount;
      }

      const sig = base58(tx.signatures[0]);
      await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
      if (res.value.err) {
        log(`Creator-Fees abholen fehlgeschlagen (${JSON.stringify(res.value.err)}), nächster Versuch in der nächsten Runde.`);
        return 0n;
      }
      log(`✓ ${formatSol(plan.amount)} SOL Creator-Fees abgeholt (${parts}), Tx ${sig}`);
    } catch (err) {
      log(`Creator-Fees abholen fehlgeschlagen (${firstLine(err)}), nächster Versuch in der nächsten Runde.`);
    }
    return 0n;
  }

  // ---------- Auszahlung ----------

  async fetchLamports(owners) {
    const map = new Map();
    for (const part of chunk(owners, 100)) {
      const infos = await this.connection.getMultipleAccountsInfo(
        part.map((o) => new PublicKey(o)),
        'confirmed',
      );
      infos.forEach((info, i) => map.set(part[i], BigInt(info?.lamports ?? 0)));
    }
    return map;
  }

  async selectForPayout(owedMap) {
    // Wallets mit unbestätigter Transaktion nicht noch einmal bezahlen.
    const inFlight = new Set(this.state.pendingBatches.flatMap((p) => p.transfers.map((t) => t.to)));
    for (const o of inFlight) owedMap.delete(o);
    if (!owedMap.size) return { payable: [], skipped: [] };
    const lamports = await this.fetchLamports([...owedMap.keys()]);
    const rentExemptMin = BigInt(await this.connection.getMinimumBalanceForRentExemption(0));
    return selectPayouts(owedMap, lamports, { minPayout: this.cfg.minPayoutLamports, rentExemptMin });
  }

  async previewPayout(shares) {
    const owed = new Map(Object.entries(this.state.wallets).map(([o, w]) => [o, BigInt(w.owed)]));
    for (const [o, s] of shares) owed.set(o, (owed.get(o) ?? 0n) + s);
    const { payable, skipped } = await this.selectForPayout(owed);
    const batches = chunk(payable, this.cfg.transfersPerTx).length;
    log(`TESTLAUF: würde ${payable.length} Wallets in ${batches} Transaktion(en) bezahlen, ${skipped.length} ansparen:`);
    for (const p of payable.slice(0, 15)) log(`   ${p.to}  ${formatSol(p.lamports, 9)} SOL`);
    if (payable.length > 15) log(`   … und ${payable.length - 15} weitere`);
  }

  async payout(roundId) {
    const owed = new Map(
      Object.entries(this.state.wallets)
        .map(([o, w]) => [o, BigInt(w.owed)])
        .filter(([, v]) => v > 0n),
    );
    const { payable, skipped } = await this.selectForPayout(owed);
    if (!payable.length) {
      log(`Keine Auszahlung fällig (${skipped.length} Wallets sparen an).`);
      return;
    }
    const batches = chunk(payable, this.cfg.transfersPerTx);
    log(`Auszahlung an ${payable.length} Wallets in ${batches.length} Transaktion(en), ${skipped.length} sparen an`);
    for (const batch of batches) {
      const ok = await this.sendBatch(batch, roundId);
      if (!ok) {
        log('Auszahlung angehalten. Offene Beträge bleiben gespeichert und folgen in der nächsten Runde.');
        break;
      }
    }
  }

  async sendBatch(transfers, roundId) {
    const { cfg, connection, state } = this;
    const payer = cfg.rewardKeypair;
    const total = sumBig(transfers.map((t) => t.lamports));
    const balance = BigInt(await connection.getBalance(payer.publicKey, 'confirmed'));
    if (balance < total + FEE_MARGIN) {
      log(`Zu wenig SOL in der Auszahl-Wallet (${formatSol(balance)} SOL, gebraucht ${formatSol(total + FEE_MARGIN)}).`);
      return false;
    }

    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
    const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight });
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 30_000 + 300 * transfers.length }));
    if (cfg.priorityFeeMicroLamports > 0) {
      tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: cfg.priorityFeeMicroLamports }));
    }
    // Notiz für Explorer und für die Wiederherstellung des Verlaufs (siehe history.js).
    tx.add(memoInstruction(payoutMemo(cfg.mint.toBase58(), roundId)));
    for (const t of transfers) {
      tx.add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(t.to), lamports: t.lamports }));
    }
    tx.sign(payer);
    const raw = tx.serialize();
    const sig = base58(tx.signature);

    // Erst merken, dann senden: Nach einem Absturz wird geprüft, ob sie angekommen ist.
    const pending = {
      sig,
      roundId,
      lastValidBlockHeight,
      createdAt: Date.now(),
      transfers: transfers.map((t) => ({ to: t.to, lamports: t.lamports.toString() })),
    };
    state.pendingBatches.push(pending);
    this.save();

    try {
      await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
    } catch (err) {
      // SendTransactionError = das RPC hat die Transaktion abgelehnt, sie wurde nie weitergeleitet.
      const rejected = err instanceof SendTransactionError;
      log(`Senden fehlgeschlagen: ${String(err?.message ?? err).split('\n')[0]}`);
      if (rejected) this.dropPending(sig, 'vom Netz abgelehnt');
      // Bei Netzwerkfehlern bleibt sie offen und wird später geprüft.
      return false;
    }

    let status;
    try {
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
      status = res.value.err ? 'failed' : 'ok';
    } catch {
      status = await this.checkSignature(sig, lastValidBlockHeight);
    }

    if (status === 'ok') {
      this.applyBatch(pending);
      log(`✓ ${transfers.length} Zahlungen, ${formatSol(total)} SOL, Tx ${sig}`);
      return true;
    }
    if (status === 'failed' || status === 'expired') this.dropPending(sig, status === 'failed' ? 'fehlgeschlagen' : 'abgelaufen');
    else log(`Tx ${sig} noch unbestätigt, wird später geprüft.`);
    return false;
  }

  /** 'ok' | 'failed' | 'expired' | 'unknown' */
  async checkSignature(sig, lastValidBlockHeight) {
    const { value } = await this.connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
    const st = value[0];
    if (st) {
      if (st.err) return 'failed';
      if (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') return 'ok';
      return 'unknown';
    }
    const height = await this.connection.getBlockHeight('confirmed');
    return height > lastValidBlockHeight ? 'expired' : 'unknown';
  }

  async resolvePending() {
    for (const p of [...this.state.pendingBatches]) {
      const status = await this.checkSignature(p.sig, p.lastValidBlockHeight);
      if (status === 'ok') {
        this.applyBatch(p);
        log(`Offene Tx ${p.sig} war erfolgreich, nachgetragen.`);
      } else if (status === 'failed' || status === 'expired') {
        this.dropPending(p.sig, status === 'failed' ? 'fehlgeschlagen' : 'abgelaufen');
      }
    }
  }

  applyBatch(p) {
    const { state } = this;
    let total = 0n;
    for (const t of p.transfers) {
      const amount = BigInt(t.lamports);
      const w = this.wallet(t.to);
      const owed = BigInt(w.owed) - amount;
      w.owed = (owed > 0n ? owed : 0n).toString();
      w.paid = (BigInt(w.paid) + amount).toString();
      w.payouts.unshift({ sig: p.sig, lamports: t.lamports, ts: Date.now(), roundId: p.roundId });
      w.payouts.length = Math.min(w.payouts.length, MAX_WALLET_PAYOUTS);
      total += amount;
    }
    state.totals.distributedLamports = (BigInt(state.totals.distributedLamports) + total).toString();
    state.totals.payoutTxs += 1;
    const r = state.rounds.find((x) => x.id === p.roundId);
    if (r) {
      r.paidLamports = (BigInt(r.paidLamports) + total).toString();
      r.paidWallets += p.transfers.length;
      r.txs.push(p.sig);
    }
    state.pendingBatches = state.pendingBatches.filter((x) => x.sig !== p.sig);
    this.save();
  }

  dropPending(sig, why) {
    this.state.pendingBatches = this.state.pendingBatches.filter((x) => x.sig !== sig);
    this.save();
    log(`Tx ${sig} ${why}: nichts ausgezahlt, Beträge bleiben gespeichert.`);
  }
}
