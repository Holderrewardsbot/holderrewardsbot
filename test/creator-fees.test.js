// Testet das Abholen der pump.fun-Creator-Fees mit nachgebauten Konten. Es wird nichts gesendet.
// (Gegen das echte Mainnet wurde der Ablauf zusätzlich per Simulation geprüft.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Keypair, PublicKey, SystemInstruction, SystemProgram, VersionedTransaction } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, NATIVE_MINT, getAssociatedTokenAddressSync } from '@solana/spl-token';
import {
  MIN_CLAIM_LAMPORTS,
  PUMP_AMM_PROGRAM,
  PUMP_PROGRAM,
  ammVaultAuthority,
  bondingCurveAddress,
  creatorVaultAddress,
  decodeBondingCurve,
  planCreatorFeeClaim,
  sharingConfigAddress,
} from '../src/creator-fees.js';
import { RewardEngine } from '../src/engine.js';

const SOL = 1_000_000_000n;
const RENT0 = 890_880;
const RENT_TOKEN = 2_039_280;
const DISC = [23, 183, 248, 55, 96, 216, 172, 96];

function curveData({ creator, complete = false, holderReward = false, cashback = false, quote = null, length = 206 }) {
  const d = Buffer.alloc(length);
  Buffer.from(DISC).copy(d, 0);
  d[48] = complete ? 1 : 0;
  creator.toBuffer().copy(d, 49);
  if (length > 82) d[82] = cashback ? 1 : 0;
  if (quote && length >= 115) quote.toBuffer().copy(d, 83);
  if (length > 124) d[124] = holderReward ? 1 : 0;
  return d;
}

function wsolAccount(owner, amount) {
  const d = Buffer.alloc(ACCOUNT_SIZE);
  AccountLayout.encode(
    {
      mint: NATIVE_MINT,
      owner,
      amount,
      delegateOption: 0,
      delegate: PublicKey.default,
      state: 1,
      isNativeOption: 1,
      isNative: BigInt(RENT_TOKEN),
      delegatedAmount: 0n,
      closeAuthorityOption: 0,
      closeAuthority: PublicKey.default,
    },
    d,
  );
  return { lamports: RENT_TOKEN + Number(amount), data: d, owner: NATIVE_MINT };
}

/** Nachgebaute Verbindung: Konten nach Adresse. */
function fakeConnection(accounts, extra = {}) {
  return {
    simulated: [],
    sent: [],
    async getMultipleAccountsInfo(keys) {
      return keys.map((k) => accounts[k.toBase58()] ?? null);
    },
    async getMinimumBalanceForRentExemption(len) {
      return len === 0 ? RENT0 : RENT_TOKEN;
    },
    async getBalance(pk) {
      return accounts[pk.toBase58()]?.lamports ?? 0;
    },
    async getLatestBlockhash() {
      return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 100 };
    },
    async simulateTransaction(tx) {
      this.simulated.push(tx);
      return { value: { err: null, logs: [] } };
    },
    async sendRawTransaction(raw) {
      this.sent.push(raw);
      return 'sig';
    },
    async confirmTransaction() {
      return { value: { err: null } };
    },
    ...extra,
  };
}

function setup({ curve = {}, vaultSol = 0n, ammSol = null, wsolExists = false, creatorIsReward = false } = {}) {
  const mint = Keypair.generate().publicKey;
  const creatorKp = Keypair.generate();
  const rewardKp = creatorIsReward ? creatorKp : Keypair.generate();
  const creator = creatorKp.publicKey;
  const accounts = {
    [bondingCurveAddress(mint).toBase58()]: { lamports: 1, data: curveData({ creator, ...curve }), owner: PUMP_PROGRAM },
  };
  if (vaultSol > 0n) accounts[creatorVaultAddress(creator).toBase58()] = { lamports: RENT0 + Number(vaultSol), data: Buffer.alloc(0) };
  if (ammSol !== null) {
    accounts[getAssociatedTokenAddressSync(NATIVE_MINT, ammVaultAuthority(creator), true).toBase58()] = wsolAccount(ammVaultAuthority(creator), ammSol);
  }
  if (wsolExists) accounts[getAssociatedTokenAddressSync(NATIVE_MINT, creator, true).toBase58()] = wsolAccount(creator, 0n);
  return { mint, creatorKp, rewardKp, creator, accounts };
}

const forwarded = (plan) => {
  const ix = plan.instructions.find((i) => i.programId.equals(SystemProgram.programId));
  return ix ? SystemInstruction.decodeTransfer(ix) : null;
};

test('Bonding Curve: Felder an den richtigen Stellen gelesen, alte kurze Konten gelten als SOL-gepaart', () => {
  const creator = Keypair.generate().publicKey;
  const c = decodeBondingCurve(curveData({ creator, complete: true, holderReward: true }));
  assert.ok(c.creator.equals(creator));
  assert.equal(c.complete, true);
  assert.equal(c.isHolderReward, true);
  assert.ok(c.quoteMint.equals(NATIVE_MINT));
  const old = decodeBondingCurve(curveData({ creator, length: 82 }));
  assert.equal(old.isHolderReward, false);
  assert.ok(old.quoteMint.equals(NATIVE_MINT));
  assert.throws(() => decodeBondingCurve(Buffer.alloc(206)), /kein pump\.fun-Token/);
});

test('Bonding-Curve-Topf: abholen und genau den Betrag an die Auszahl-Wallet weiterleiten', async () => {
  const s = setup({ vaultSol: SOL / 10n });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.rewardKp.publicKey });
  assert.equal(plan.skip, undefined);
  assert.equal(plan.amount, SOL / 10n);
  assert.equal(plan.bondingCurve, SOL / 10n);
  assert.equal(plan.pumpSwap, 0n);
  assert.ok(plan.instructions[0].programId.equals(PUMP_PROGRAM));
  assert.deepEqual([...plan.instructions[0].data], [207, 17, 138, 242, 4, 34, 19, 56]);
  assert.ok(plan.instructions[0].keys[0].pubkey.equals(s.creator), 'erstes Konto ist der Creator');
  assert.ok(plan.instructions[0].keys[2].pubkey.equals(creatorVaultAddress(s.creator)));
  const t = forwarded(plan);
  assert.ok(t.fromPubkey.equals(s.creator) && t.toPubkey.equals(s.rewardKp.publicKey));
  assert.equal(BigInt(t.lamports), SOL / 10n, 'die Miete des Topfs bleibt drin');
  assert.equal(plan.creatorSigns, true);
});

test('PumpSwap-Topf: WSOL-Konto anlegen, abholen, auspacken, Miete zurück an die Auszahl-Wallet', async () => {
  const s = setup({ vaultSol: SOL / 100n, ammSol: SOL / 20n, curve: { complete: true } });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.rewardKp.publicKey });
  assert.equal(plan.amount, SOL / 100n + SOL / 20n);
  assert.equal(plan.pumpSwap, SOL / 20n);
  const amm = plan.instructions.find((i) => i.programId.equals(PUMP_AMM_PROGRAM));
  assert.deepEqual([...amm.data], [160, 57, 89, 42, 181, 139, 43, 66]);
  assert.ok(amm.keys[2].pubkey.equals(s.creator));
  assert.equal(plan.instructions.length, 5, 'curve, ATA anlegen, swap, schließen, weiterleiten');
  assert.equal(BigInt(forwarded(plan).lamports), SOL / 100n + SOL / 20n + BigInt(RENT_TOKEN));
});

test('Creator zahlt selbst (Auszahl-Wallet leer): WSOL-Konto auf seine Kosten, Miete wird nicht weitergeleitet', async () => {
  const s = setup({ ammSol: SOL / 20n });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), {
    mint: s.mint,
    creator: s.creator,
    rewardWallet: s.rewardKp.publicKey,
    payer: s.creator,
  });
  assert.ok(plan.instructions[0].keys[0].pubkey.equals(s.creator), 'Creator legt das WSOL-Konto an');
  assert.equal(BigInt(forwarded(plan).lamports), SOL / 20n);
});

test('Vorhandenes WSOL-Konto: keine Miete weiterleiten', async () => {
  const s = setup({ ammSol: SOL / 20n, wsolExists: true });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.rewardKp.publicKey });
  assert.equal(plan.instructions.length, 3, 'swap, schließen, weiterleiten');
  assert.equal(BigInt(forwarded(plan).lamports), SOL / 20n);
});

test('Auszahl-Wallet ist selbst der Creator: abholen ohne Weiterleitung', async () => {
  const s = setup({ vaultSol: SOL, creatorIsReward: true });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.creator });
  assert.equal(plan.amount, SOL);
  assert.equal(forwarded(plan), null);
  assert.equal(plan.creatorSigns, false);
});

test('Kleinstbeträge werden nicht abgeholt', async () => {
  const s = setup({ vaultSol: MIN_CLAIM_LAMPORTS - 1n });
  const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.rewardKp.publicKey });
  assert.equal(plan.amount, 0n);
  assert.equal(plan.instructions.length, 0);
});

test('Nichts abzuholen: Holder-Rewards-Coin, Cashback, Fee-Sharing, fremder Creator, kein pump.fun-Token', async () => {
  const cases = [
    [{ curve: { holderReward: true }, vaultSol: SOL }, /Holder Rewards/],
    [{ curve: { cashback: true }, vaultSol: SOL }, /Cashback/],
    [{ curve: { quote: Keypair.generate().publicKey }, vaultSol: SOL }, /nicht gegen SOL/],
  ];
  for (const [opts, re] of cases) {
    const s = setup(opts);
    const plan = await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: s.creator, rewardWallet: s.rewardKp.publicKey });
    assert.match(plan.skip, re);
    assert.equal(plan.amount, 0n);
  }
  const s = setup({ vaultSol: SOL });
  const other = Keypair.generate().publicKey;
  assert.match((await planCreatorFeeClaim(fakeConnection(s.accounts), { mint: s.mint, creator: other, rewardWallet: other })).skip, /Creator laut pump\.fun/);
  const shared = setup({ vaultSol: SOL });
  shared.accounts[bondingCurveAddress(shared.mint).toBase58()].data = curveData({ creator: sharingConfigAddress(shared.mint) });
  assert.match(
    (await planCreatorFeeClaim(fakeConnection(shared.accounts), { mint: shared.mint, creator: shared.creator, rewardWallet: shared.creator })).skip,
    /Fee-Sharing/,
  );
  assert.match((await planCreatorFeeClaim(fakeConnection({}), { mint: s.mint, creator: s.creator, rewardWallet: s.creator })).skip, /Keine pump\.fun/);
});

function engineFor(s, conn, overrides = {}) {
  return new RewardEngine(
    {
      cluster: 'devnet',
      mint: s.mint,
      rewardKeypair: s.rewardKp,
      rewardWallet: s.rewardKp.publicKey,
      creatorKeypair: s.creatorKp,
      claimCreatorFees: true,
      priorityFeeMicroLamports: 0,
      dryRun: false,
      dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'holder-rewards-cf-')),
      minTokenBalance: '0',
      ...overrides,
    },
    conn,
    { decimals: 6, programId: PUMP_PROGRAM },
  );
}

test('Engine live: eine Transaktion, von Auszahl- und Creator-Wallet unterschrieben', async () => {
  const s = setup({ vaultSol: SOL / 10n });
  s.accounts[s.rewardKp.publicKey.toBase58()] = { lamports: Number(SOL / 50n), data: Buffer.alloc(0) };
  const conn = fakeConnection(s.accounts);
  const preview = await engineFor(s, conn).collectCreatorFees();
  assert.equal(preview, 0n, 'live zählt der echte Kontostand, nicht die Vorschau');
  assert.equal(conn.sent.length, 1);
  const tx = VersionedTransaction.deserialize(conn.sent[0]);
  const keys = tx.message.staticAccountKeys;
  assert.ok(keys[0].equals(s.rewardKp.publicKey), 'Auszahl-Wallet zahlt die Gebühr');
  assert.equal(tx.message.header.numRequiredSignatures, 2);
  assert.ok(keys.slice(0, 2).some((k) => k.equals(s.creator)), 'Creator unterschreibt die Weiterleitung');
});

test('Engine mit leerer Auszahl-Wallet: Creator zahlt die Gebühr und unterschreibt allein', async () => {
  const s = setup({ vaultSol: SOL / 10n });
  const conn = fakeConnection(s.accounts);
  await engineFor(s, conn).collectCreatorFees();
  assert.equal(conn.sent.length, 1);
  const tx = VersionedTransaction.deserialize(conn.sent[0]);
  assert.ok(tx.message.staticAccountKeys[0].equals(s.creator), 'Creator zahlt die Gebühr');
  assert.equal(tx.message.header.numRequiredSignatures, 1);
  assert.ok(tx.message.staticAccountKeys.some((k) => k.equals(s.rewardKp.publicKey)), 'Fees gehen trotzdem an die Auszahl-Wallet');
});

test('Engine im Testlauf: simuliert nur und zählt den Betrag in die Vorschau', async () => {
  const s = setup({ vaultSol: SOL / 10n });
  const conn = fakeConnection(s.accounts);
  const preview = await engineFor(s, conn, { dryRun: true }).collectCreatorFees();
  assert.equal(preview, SOL / 10n);
  assert.equal(conn.sent.length, 0);
  assert.equal(conn.simulated.length, 1);
});

test('Engine: Fehler beim Abholen halten die Runde nicht auf, abgeschaltet passiert nichts', async () => {
  const s = setup({ vaultSol: SOL / 10n });
  const broken = fakeConnection(s.accounts, {
    async sendRawTransaction() {
      throw new Error('RPC weg');
    },
  });
  assert.equal(await engineFor(s, broken).collectCreatorFees(), 0n);
  const conn = fakeConnection(s.accounts);
  assert.equal(await engineFor(s, conn, { claimCreatorFees: false }).collectCreatorFees(), 0n);
  assert.equal(conn.sent.length + conn.simulated.length, 0);
});
