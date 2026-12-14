// Wiederherstellung des Verlaufs aus der Blockchain (für Gratis-Hoster ohne dauerhaften Speicher).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { MEMO_PROGRAM_ID, applyHistory, loadPayoutHistory, parsePayoutTx, payoutMemo } from '../src/history.js';
import { emptyState } from '../src/store.js';

const pk = () => Keypair.generate().publicKey;
const REWARD = pk();
const MINT = pk().toBase58();
const OTHER_MINT = pk().toBase58();
const [A, B, C] = [pk().toBase58(), pk().toBase58(), pk().toBase58()];
const CB = { toBase58: () => 'ComputeBudget111111111111111111111111111111' };
const SYS = { toBase58: () => '11111111111111111111111111111111' };

const memo = (text) => ({ program: 'spl-memo', programId: MEMO_PROGRAM_ID, parsed: text });
const transfer = (to, lamports, from = REWARD.toBase58()) => ({
  program: 'system',
  programId: SYS,
  parsed: { type: 'transfer', info: { source: from, destination: to, lamports } },
});
const tx = (instructions, { payer = REWARD, err = null, blockTime = 1_800_000_000 } = {}) => ({
  blockTime,
  meta: { err },
  transaction: { message: { accountKeys: [{ pubkey: payer }], instructions } },
});
const opts = { rewardWallet: REWARD.toBase58(), mint: MINT };

test('Memo-Format passt in den Parser', () => {
  assert.match(payoutMemo(MINT, 42), /^Holder Rewards R42 \w{8}$/);
});

test('parsePayoutTx erkennt nur echte Auszahlungen dieses Tokens', () => {
  const ok = tx([{ programId: CB }, { programId: CB }, memo(payoutMemo(MINT, 3)), transfer(A, 500), transfer(B, 300)]);
  assert.deepEqual(parsePayoutTx(ok, opts), {
    roundId: 3,
    transfers: [
      { to: A, lamports: 500n },
      { to: B, lamports: 300n },
    ],
  });
  // Abheben ohne Memo, anderes Token, fremder Zahler, fehlgeschlagen, fremde Anweisung → nicht zählen
  assert.equal(parsePayoutTx(tx([transfer(A, 1)]), opts), null);
  assert.equal(parsePayoutTx(tx([memo(payoutMemo(OTHER_MINT, 3)), transfer(A, 1)]), opts), null);
  assert.equal(parsePayoutTx(tx([memo(payoutMemo(MINT, 3)), transfer(A, 1)], { payer: pk() }), opts), null);
  assert.equal(parsePayoutTx(tx([memo(payoutMemo(MINT, 3)), transfer(A, 1)], { err: { x: 1 } }), opts), null);
  assert.equal(parsePayoutTx(tx([memo(payoutMemo(MINT, 3)), transfer(A, 1), { programId: pk() }]), opts), null);
  assert.equal(parsePayoutTx(tx([memo(payoutMemo(MINT, 3)), transfer(A, 1, pk().toBase58())]), opts), null);
  assert.equal(parsePayoutTx(tx([memo('Holder Rewards R3 xyz'), transfer(A, 1)]), opts), null);
});

test('applyHistory baut Runden, Summen und Wallet-Verlauf auf', () => {
  const state = emptyState(MINT, 'devnet');
  // neueste zuerst, wie getSignaturesForAddress
  const payouts = [
    { roundId: 2, sig: 's3', ts: 3000, transfers: [{ to: A, lamports: 100n }] },
    { roundId: 1, sig: 's2', ts: 2000, transfers: [{ to: C, lamports: 50n }] },
    { roundId: 1, sig: 's1', ts: 1000, transfers: [{ to: A, lamports: 200n }, { to: B, lamports: 300n }] },
  ];
  const res = applyHistory(state, payouts);
  assert.equal(res.rounds, 2);
  assert.equal(res.lastRoundId, 2);
  assert.equal(state.totals.distributedLamports, '650');
  assert.equal(state.totals.payoutTxs, 3);
  assert.deepEqual(state.rounds.map((r) => [r.id, r.paidLamports, r.paidWallets, r.txs]), [
    [2, '100', 1, ['s3']],
    [1, '550', 3, ['s1', 's2']],
  ]);
  assert.equal(state.wallets[A].paid, '300');
  assert.equal(state.wallets[A].owed, '0');
  assert.deepEqual(state.wallets[A].payouts.map((p) => p.sig), ['s3', 's1']);
});

test('loadPayoutHistory lädt nur Kandidaten mit passendem Memo', async () => {
  const fetched = [];
  const sigInfos = [
    { signature: 'p1', err: null, memo: `[30] ${payoutMemo(MINT, 1)}`, blockTime: 10 },
    { signature: 'in', err: null, memo: null, blockTime: 9 },
    { signature: 'other', err: null, memo: `[30] ${payoutMemo(OTHER_MINT, 1)}`, blockTime: 8 },
  ];
  const conn = {
    async getSignaturesForAddress() {
      return sigInfos;
    },
    async getParsedTransactions(sigs) {
      fetched.push(...sigs);
      return sigs.map(() => tx([memo(payoutMemo(MINT, 1)), transfer(A, 7)], { blockTime: 10 }));
    },
  };
  const payouts = await loadPayoutHistory(conn, opts);
  assert.deepEqual(fetched, ['p1']);
  assert.equal(payouts.length, 1);
  assert.equal(payouts[0].ts, 10_000);
});
