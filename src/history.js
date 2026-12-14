// Verlauf aus der Blockchain wiederherstellen.
// Gratis-Hoster löschen bei jedem Neustart die Festplatte. Damit Verlauf, Summen und
// "bisher erhalten" je Wallet nicht verloren gehen, trägt jede Auszahlung eine Notiz (Memo)
// wie "Holder Rewards R12 CRzK94rx". Daran erkennt der Bot seine eigenen Zahlungen wieder.
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { chunk, sleep } from './util.js';

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const COMPUTE_BUDGET_ID = 'ComputeBudget111111111111111111111111111111';
const MEMO_RE = /^Holder Rewards R(\d+) ([1-9A-HJ-NP-Za-km-z]{8})$/;

export function payoutMemo(mint, roundId) {
  return `Holder Rewards R${roundId} ${String(mint).slice(0, 8)}`;
}

export function memoInstruction(text) {
  return new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [], data: Buffer.from(text, 'utf8') });
}

const keyStr = (k) => (typeof k === 'string' ? k : (k?.pubkey ?? k)?.toBase58?.() ?? String(k?.pubkey ?? k));

/**
 * Erkennt eine Auszahlung des Bots in einer (jsonParsed) Transaktion.
 * Nur wenn: Auszahl-Wallet zahlt die Gebühr, Memo passt zu diesem Token, und sonst nur
 * Überweisungen aus der Auszahl-Wallet (plus Gebühren-Einstellungen). Alles andere → null.
 */
export function parsePayoutTx(tx, { rewardWallet, mint }) {
  if (!tx || tx.meta?.err) return null;
  const msg = tx.transaction?.message;
  if (!msg || keyStr(msg.accountKeys?.[0]) !== rewardWallet) return null;
  let roundId = null;
  const transfers = [];
  for (const ix of msg.instructions) {
    const pid = keyStr(ix.programId);
    if (pid === MEMO_PROGRAM_ID.toBase58()) {
      const m = (typeof ix.parsed === 'string' ? ix.parsed : '').match(MEMO_RE);
      if (!m || m[2] !== String(mint).slice(0, 8) || roundId !== null) return null;
      roundId = Number(m[1]);
    } else if (ix.program === 'system' && ix.parsed?.type === 'transfer') {
      if (ix.parsed.info.source !== rewardWallet) return null;
      transfers.push({ to: ix.parsed.info.destination, lamports: BigInt(ix.parsed.info.lamports) });
    } else if (pid !== COMPUTE_BUDGET_ID) {
      return null;
    }
  }
  if (roundId === null || !transfers.length) return null;
  return { roundId, transfers };
}

/** Lädt alle Auszahlungen dieses Tokens aus der Blockchain, neueste zuerst. */
export async function loadPayoutHistory(connection, { rewardWallet, mint, maxSignatures = 5000, onProgress } = {}) {
  const wallet = new PublicKey(rewardWallet);
  const prefix = String(mint).slice(0, 8);
  const candidates = [];
  let before;
  let seen = 0;
  while (seen < maxSignatures) {
    const page = await connection.getSignaturesForAddress(wallet, { before, limit: 1000 }, 'confirmed');
    seen += page.length;
    // Vorfilter über das Memo-Feld spart das Laden aller anderen Transaktionen (Einzahlungen usw.).
    for (const s of page) if (!s.err && s.memo?.includes('Holder Rewards R') && s.memo.includes(prefix)) candidates.push(s);
    if (page.length < 1000) break;
    before = page.at(-1).signature;
  }

  const payouts = [];
  const opts = { maxSupportedTransactionVersion: 0, commitment: 'confirmed' };
  for (const part of chunk(candidates, 10)) {
    const sigs = part.map((s) => s.signature);
    let txs;
    try {
      txs = await connection.getParsedTransactions(sigs, opts);
    } catch {
      txs = [];
      for (const s of sigs) txs.push(await connection.getParsedTransaction(s, opts).catch(() => null));
    }
    txs.forEach((tx, i) => {
      const p = parsePayoutTx(tx, { rewardWallet, mint });
      if (p) payouts.push({ ...p, sig: sigs[i], ts: (tx.blockTime ?? part[i].blockTime ?? 0) * 1000 });
    });
    onProgress?.(payouts.length, candidates.length);
    if (candidates.length > 10) await sleep(1000); // Gratis-RPCs begrenzen Anfragen pro Sekunde
  }
  return payouts;
}

/** Trägt den geladenen Verlauf in einen leeren Zustand ein. Angesparte Beträge kennt die Kette nicht (bleiben 0). */
export function applyHistory(state, payouts, { maxRounds = 100, maxWalletPayouts = 20 } = {}) {
  const rounds = new Map();
  let total = 0n;
  for (const p of payouts) {
    const sum = p.transfers.reduce((a, t) => a + t.lamports, 0n);
    total += sum;
    let r = rounds.get(p.roundId);
    if (!r) {
      r = { id: p.roundId, startedAt: p.ts, endedAt: p.ts, paid: 0n, paidWallets: 0, txs: [] };
      rounds.set(p.roundId, r);
    }
    r.startedAt = Math.min(r.startedAt, p.ts);
    r.endedAt = Math.max(r.endedAt, p.ts);
    r.paid += sum;
    r.paidWallets += p.transfers.length;
    r.txs.unshift(p.sig); // ältere zuerst, wie beim Senden
    for (const t of p.transfers) {
      const w = (state.wallets[t.to] ??= { owed: '0', paid: '0', lastWeight: '0', payouts: [] });
      w.paid = (BigInt(w.paid) + t.lamports).toString();
      if (w.payouts.length < maxWalletPayouts) {
        w.payouts.push({ sig: p.sig, lamports: t.lamports.toString(), ts: p.ts, roundId: p.roundId });
      }
    }
  }
  const list = [...rounds.values()]
    .sort((a, b) => b.id - a.id)
    .map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      potLamports: r.paid.toString(),
      holders: null,
      totalWeight: '0',
      snapshots: null,
      paidLamports: r.paid.toString(),
      paidWallets: r.paidWallets,
      txs: r.txs,
      restored: true,
    }));
  state.rounds = list.slice(0, maxRounds);
  state.totals = { distributedLamports: total.toString(), rounds: list.length, payoutTxs: payouts.length };
  return { rounds: list.length, txs: payouts.length, total, lastRoundId: list[0]?.id ?? 0 };
}
