// Testet den kompletten Ablauf (Snapshots -> Zuteilung -> Auszahlung) mit einem
// nachgebauten Solana-Netz. Es wird nichts gesendet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Keypair,
  PublicKey,
  SendTransactionError,
  SystemInstruction,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { RewardEngine } from '../src/engine.js';
import { MEMO_PROGRAM_ID, payoutMemo } from '../src/history.js';

const SOL = 1_000_000_000n;
const payer = Keypair.generate();
const [A, B, C, D] = Array.from({ length: 4 }, () => Keypair.generate().publicKey.toBase58());
const POOL = PublicKey.findProgramAddressSync([Buffer.from('pool')], SystemProgram.programId)[0].toBase58();
const FAKE_BLOCKHASH = Keypair.generate().publicKey.toBase58();

function makeCfg(overrides = {}) {
  return {
    cluster: 'devnet',
    mint: Keypair.generate().publicKey,
    tokenName: 'Test',
    tokenSymbol: 'TST',
    rewardKeypair: payer,
    rewardWallet: payer.publicKey,
    roundMinutes: 1,
    snapshotsPerRound: 2,
    weightMode: 'min',
    distributePercent: 100,
    reserveLamports: 50_000_000n, // 0.05 SOL
    minTokenBalance: '0',
    minPayoutLamports: 10_000n,
    exclude: new Set([payer.publicKey.toBase58()]),
    excludeOffCurve: true,
    transfersPerTx: 18,
    priorityFeeMicroLamports: 0,
    dryRun: false,
    dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'holder-rewards-')),
    ...overrides,
  };
}

function mockConnection({ snapshots, balance, lamports = {} }) {
  let snapIdx = 0;
  const conn = {
    sent: [],
    statuses: {},
    sendImpl: null,
    async getProgramAccounts() {
      const h = snapshots[Math.min(snapIdx++, snapshots.length - 1)];
      return Object.entries(h).map(([owner, amount]) => {
        const data = Buffer.alloc(40);
        new PublicKey(owner).toBuffer().copy(data, 0);
        data.writeBigUInt64LE(BigInt(amount), 32);
        return { pubkey: Keypair.generate().publicKey, account: { data } };
      });
    },
    async getBalance() {
      return Number(balance.value);
    },
    async getMultipleAccountsInfo(keys) {
      return keys.map((k) => (lamports[k.toBase58()] ? { lamports: lamports[k.toBase58()] } : null));
    },
    async getMinimumBalanceForRentExemption() {
      return 890_880;
    },
    async getLatestBlockhash() {
      return { blockhash: FAKE_BLOCKHASH, lastValidBlockHeight: 1_000 };
    },
    async sendRawTransaction(raw) {
      conn.sent.push(raw);
      if (conn.sendImpl) return conn.sendImpl(raw);
      return 'ok';
    },
    async confirmTransaction() {
      return { value: { err: null } };
    },
    async getSignatureStatuses(sigs) {
      return { value: sigs.map((s) => conn.statuses[s] ?? null) };
    },
    async getBlockHeight() {
      return 900;
    },
  };
  return conn;
}

function transfersOf(raw) {
  return Transaction.from(raw)
    .instructions.filter((ix) => ix.programId.equals(SystemProgram.programId))
    .map((ix) => {
      const d = SystemInstruction.decodeTransfer(ix);
      return [d.toPubkey.toBase58(), BigInt(d.lamports)];
    });
}

// B verkauft zwischen den Snapshots die Hälfte; der Pool (PDA) wird ausgeschlossen;
// D bekommt so wenig, dass es bei einer leeren Wallet angespart werden muss.
const SNAPS = [
  { [A]: 6000, [B]: 3000, [C]: 999, [D]: 1, [POOL]: 100000 },
  { [A]: 6000, [B]: 1500, [C]: 999, [D]: 1, [POOL]: 100000 },
];

test('Runde: anteilig zuteilen, auszahlen, Kleinstbetrag ansparen', async () => {
  const balance = { value: 1_050_000_000n }; // 1.05 SOL, Reserve 0.05 -> Topf 1 SOL
  const conn = mockConnection({ snapshots: SNAPS, balance, lamports: { [A]: 5_000_000 } });
  const engine = new RewardEngine(makeCfg(), conn, { programId: TOKEN_PROGRAM_ID, decimals: 6 });

  engine.startRound();
  await engine.snapshot();
  await engine.snapshot();
  assert.equal(engine.state.lastSnapshot.excluded[0].owner, POOL);
  await engine.finishRound();

  // Gewichte (min): A 6000, B 1500, C 999, D 1 -> Summe 8500
  const expected = {
    [A]: (SOL * 6000n) / 8500n,
    [B]: (SOL * 1500n) / 8500n,
    [C]: (SOL * 999n) / 8500n,
    [D]: (SOL * 1n) / 8500n,
  };
  assert.equal(conn.sent.length, 1);
  const sent = Object.fromEntries(transfersOf(conn.sent[0]));
  assert.deepEqual(sent, { [A]: expected[A], [B]: expected[B], [C]: expected[C] });
  assert.equal(sent[POOL], undefined);

  const s = engine.state;
  assert.equal(s.wallets[A].paid, expected[A].toString());
  assert.equal(s.wallets[A].owed, '0');
  assert.equal(s.wallets[D].owed, expected[D].toString(), 'D spart an (leere Wallet, Betrag < Rent)');
  assert.equal(s.wallets[D].paid, '0');
  assert.equal(s.pendingBatches.length, 0);
  assert.equal(s.rounds[0].paidWallets, 3);
  assert.equal(
    s.totals.distributedLamports,
    (expected[A] + expected[B] + expected[C]).toString(),
  );

  // Zustand liegt auf der Platte und lässt sich wieder laden.
  const reloaded = new RewardEngine(engine.cfg, conn, engine.mintInfo);
  assert.equal(reloaded.state.wallets[D].owed, expected[D].toString());
});

test('Nächste Runde: Angespartes wird beim Topf berücksichtigt (keine Doppelverteilung)', async () => {
  const balance = { value: 1_050_000_000n };
  const conn = mockConnection({ snapshots: SNAPS, balance });
  const engine = new RewardEngine(makeCfg({ minPayoutLamports: 10n ** 9n }), conn, {
    programId: TOKEN_PROGRAM_ID,
    decimals: 6,
  });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound(); // alles angespart (Mindestbetrag 1 SOL)
  assert.equal(conn.sent.length, 0);
  const owedAfter1 = engine.owedTotal();
  assert.ok(owedAfter1 > 0n && owedAfter1 <= SOL);

  engine.startRound();
  await engine.snapshot();
  await engine.finishRound(); // kein neues Geld eingegangen -> Topf (fast) leer
  assert.ok(engine.owedTotal() - owedAfter1 <= 1n, 'Es darf nichts doppelt zugeteilt werden');
});

test('Netzwerkfehler beim Senden: bleibt offen und wird später nachgetragen', async () => {
  const balance = { value: 1_050_000_000n };
  const conn = mockConnection({ snapshots: [{ [A]: 10 }], balance, lamports: { [A]: 1 } });
  conn.sendImpl = () => {
    throw new Error('fetch failed');
  };
  const engine = new RewardEngine(makeCfg(), conn, { programId: TOKEN_PROGRAM_ID, decimals: 6 });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound();

  assert.equal(engine.state.pendingBatches.length, 1);
  assert.equal(engine.state.wallets[A].paid, '0');

  // Solange die Tx offen ist, wird diese Wallet nicht noch einmal bezahlt.
  conn.sendImpl = null;
  await engine.payout(1);
  assert.equal(conn.sent.length, 1);

  // Später stellt sich heraus: die Tx ist doch angekommen.
  const sig = engine.state.pendingBatches[0].sig;
  conn.statuses[sig] = { err: null, confirmationStatus: 'confirmed' };
  await engine.resolvePending();
  assert.equal(engine.state.pendingBatches.length, 0);
  assert.equal(engine.state.wallets[A].owed, '0');
  assert.equal(engine.state.wallets[A].paid, String(SOL));
});

test('Abgelehnte Transaktion: nichts ausgezahlt, Betrag bleibt gespeichert', async () => {
  const balance = { value: 1_050_000_000n };
  const conn = mockConnection({ snapshots: [{ [A]: 10 }], balance, lamports: { [A]: 1 } });
  conn.sendImpl = () => {
    throw new SendTransactionError({ action: 'simulate', signature: '', transactionMessage: 'insufficient funds' });
  };
  const engine = new RewardEngine(makeCfg(), conn, { programId: TOKEN_PROGRAM_ID, decimals: 6 });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound();
  assert.equal(engine.state.pendingBatches.length, 0);
  assert.equal(engine.state.wallets[A].owed, String(SOL));
  assert.equal(engine.state.wallets[A].paid, '0');
});

test('Abgelaufene Transaktion wird verworfen, Betrag bleibt offen', async () => {
  const balance = { value: 1_050_000_000n };
  const conn = mockConnection({ snapshots: [{ [A]: 10 }], balance, lamports: { [A]: 1 } });
  conn.sendImpl = () => {
    throw new Error('socket hang up');
  };
  const engine = new RewardEngine(makeCfg(), conn, { programId: TOKEN_PROGRAM_ID, decimals: 6 });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound();
  assert.equal(engine.state.pendingBatches.length, 1);
  conn.getBlockHeight = async () => 2_000; // Blockhash abgelaufen, Tx nie angekommen
  await engine.resolvePending();
  assert.equal(engine.state.pendingBatches.length, 0);
  assert.equal(engine.state.wallets[A].owed, String(SOL));
});

test('Viele Holder werden auf mehrere Transaktionen verteilt, jede passt in die Größenbegrenzung', async () => {
  const holders = Object.fromEntries(Array.from({ length: 45 }, () => [Keypair.generate().publicKey.toBase58(), 100]));
  const lamports = Object.fromEntries(Object.keys(holders).map((k) => [k, 1]));
  const conn = mockConnection({ snapshots: [holders], balance: { value: 10n * SOL }, lamports });
  const engine = new RewardEngine(makeCfg({ transfersPerTx: 19, priorityFeeMicroLamports: 5000 }), conn, {
    programId: TOKEN_PROGRAM_ID,
    decimals: 6,
  });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound();
  assert.equal(conn.sent.length, 3); // 19 + 19 + 7
  for (const raw of conn.sent) {
    assert.ok(raw.length <= 1232, `Tx zu groß: ${raw.length} Bytes`);
    const memo = Transaction.from(raw).instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM_ID));
    assert.equal(memo?.data.toString(), payoutMemo(engine.cfg.mint.toBase58(), 1));
  }
  assert.equal(Object.values(engine.state.wallets).filter((w) => w.paid !== '0').length, 45);
});

test('Testlauf (DRY_RUN) sendet nichts und speichert nichts', async () => {
  const cfg = makeCfg({ dryRun: true });
  const conn = mockConnection({ snapshots: SNAPS, balance: { value: 1_050_000_000n } });
  const engine = new RewardEngine(cfg, conn, { programId: TOKEN_PROGRAM_ID, decimals: 6 });
  engine.startRound();
  await engine.snapshot();
  await engine.finishRound();
  assert.equal(conn.sent.length, 0);
  assert.equal(fs.existsSync(path.join(cfg.dataDir, 'state.json')), false);
});
