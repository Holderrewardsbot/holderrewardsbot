import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, computePot, computeWeights, selectPayouts } from '../src/rewards.js';
import { base58, base58Decode, chunk, decimalToRaw, formatSol } from '../src/util.js';
import { keypairFromSecret } from '../src/config.js';
import { Keypair } from '@solana/web3.js';

const snap = (balances) => ({ ts: 0, balances: Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, String(v)])) });

test('min: niedrigster Bestand zählt, wer zwischendurch 0 hat, bekommt nichts', () => {
  const w = computeWeights([snap({ A: 100, B: 50, C: 10 }), snap({ A: 80, B: 70 })], 'min');
  assert.equal(w.get('A'), 80n);
  assert.equal(w.get('B'), 50n);
  assert.equal(w.has('C'), false); // im 2. Snapshot verkauft
});

test('avg: Durchschnitt über alle Snapshots', () => {
  const w = computeWeights([snap({ A: 100, C: 10 }), snap({ A: 50 })], 'avg');
  assert.equal(w.get('A'), 75n);
  assert.equal(w.get('C'), 5n);
});

test('Mindestbestand filtert kleine Holder', () => {
  const w = computeWeights([snap({ A: 100, B: 99 })], 'min', 100n);
  assert.deepEqual([...w.keys()], ['A']);
});

test('allocate: anteilig, abgerundet, Rest bleibt', () => {
  const weights = new Map([['A', 2n], ['B', 1n]]);
  const { shares, totalWeight, dust } = allocate(100n, weights);
  assert.equal(totalWeight, 3n);
  assert.equal(shares.get('A'), 66n);
  assert.equal(shares.get('B'), 33n);
  assert.equal(dust, 1n);
});

test('allocate: leerer Topf oder keine Holder', () => {
  assert.equal(allocate(0n, new Map([['A', 1n]])).shares.size, 0);
  assert.equal(allocate(100n, new Map()).dust, 100n);
});

test('computePot: Reserve und offene Beträge werden abgezogen', () => {
  assert.deepEqual(computePot({ balance: 1000n, reserve: 100n, owedTotal: 300n, percent: 100 }), { available: 600n, pot: 600n });
  assert.equal(computePot({ balance: 1000n, reserve: 100n, owedTotal: 300n, percent: 50 }).pot, 300n);
  assert.equal(computePot({ balance: 100n, reserve: 100n, owedTotal: 1n, percent: 100 }).pot, 0n);
});

test('selectPayouts: Mindestbetrag und Rent-Regel für leere Wallets', () => {
  const owed = new Map([
    ['big', 5_000_000n],
    ['tiny', 5_000n], // unter Mindestbetrag
    ['emptySmall', 500_000n], // Wallet hat 0 SOL und Betrag < Rent
    ['emptyBig', 1_000_000n], // Wallet hat 0 SOL, Betrag >= Rent
    ['fundedSmall', 500_000n], // Wallet hat SOL: kleiner Betrag geht
  ]);
  const lamports = new Map([['big', 1n], ['fundedSmall', 10_000_000n]]);
  const { payable, skipped } = selectPayouts(owed, lamports, { minPayout: 10_000n, rentExemptMin: 890_880n });
  assert.deepEqual(payable.map((p) => p.to), ['big', 'emptyBig', 'fundedSmall']);
  assert.deepEqual(
    skipped.map((s) => [s.to, s.reason]),
    [['tiny', 'unter_mindestbetrag'], ['emptySmall', 'leere_wallet_rent']],
  );
});

test('Privater Schlüssel: JSON und Base58 (Phantom) ergeben dieselbe Wallet', () => {
  const kp = Keypair.generate();
  const fromJson = keypairFromSecret(JSON.stringify(Array.from(kp.secretKey)));
  const fromB58 = keypairFromSecret(base58(kp.secretKey));
  assert.equal(fromJson.publicKey.toBase58(), kp.publicKey.toBase58());
  assert.equal(fromB58.publicKey.toBase58(), kp.publicKey.toBase58());
  assert.deepEqual(base58Decode(base58(Uint8Array.from([0, 0, 7, 255]))), Uint8Array.from([0, 0, 7, 255]));
  assert.throws(() => keypairFromSecret('nicht-gültig!'));
  assert.throws(() => keypairFromSecret('[1,2,3]'));
});

test('Hilfsfunktionen', () => {
  assert.equal(base58(Uint8Array.from([0, 0, 1])), '112');
  assert.equal(base58(Uint8Array.from([0xff])), '5Q');
  assert.equal(decimalToRaw('0.05', 9), 50_000_000n);
  assert.equal(decimalToRaw('12', 6), 12_000_000n);
  assert.equal(decimalToRaw('1.23456789', 2), 123n);
  assert.throws(() => decimalToRaw('-1', 9));
  assert.equal(formatSol(1_500_000_000n), '1.5');
  assert.equal(formatSol(123n, 9), '0.000000123');
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
