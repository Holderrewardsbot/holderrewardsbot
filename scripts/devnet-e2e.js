// Echter Ende-zu-Ende-Test auf dem DEVNET (Spielgeld), nach "npm run devnet:setup":
//   Snapshot 1 → holder-2 verkauft 80 % an eine neue Wallet → Snapshot 2 → Auszahlung
//   → danach wird on-chain geprüft, ob jede Wallet genau den gebuchten Betrag bekommen hat.
//   npm run devnet:e2e
import fs from 'node:fs';
import path from 'node:path';
import { Keypair, PublicKey } from '@solana/web3.js';
import { getAccount, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, transfer } from '@solana/spl-token';
import { loadConfig } from '../src/config.js';
import { createEngine } from '../src/engine.js';
import { acquireLock } from '../src/store.js';
import { formatSol, log, sleep } from '../src/util.js';

const cfg = loadConfig();
if (cfg.cluster !== 'devnet') {
  console.error('Dieser Test läuft nur auf dem Devnet.');
  process.exit(1);
}
acquireLock(cfg.dataDir);
const engine = await createEngine(cfg);
const { connection, mintInfo } = engine;
const payer = cfg.rewardKeypair;

const dir = path.resolve('devnet', 'holders');
const loadKp = (name) => {
  const file = path.join(dir, `${name}.json`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(Array.from(Keypair.generate().secretKey)));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, 'utf8'))));
};
const names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
if (!names.includes('buyer')) names.push('buyer');
const kps = Object.fromEntries(names.map((n) => [n, loadKp(n)]));
const nameOf = Object.fromEntries(Object.entries(kps).map(([n, kp]) => [kp.publicKey.toBase58(), n]));
const lamportsOf = async () =>
  Object.fromEntries(await Promise.all(names.map(async (n) => [n, BigInt(await connection.getBalance(kps[n].publicKey))])));

const paidBefore = Object.fromEntries(names.map((n) => [n, BigInt(engine.state.wallets[kps[n].publicKey.toBase58()]?.paid ?? 0)]));
const solBefore = await lamportsOf();

// --- Runde mit Verkauf zwischen den Snapshots ---
engine.startRound();
const snap1 = await engine.snapshot();

const seller = kps['holder-2'];
const sellerAta = getAssociatedTokenAddressSync(cfg.mint, seller.publicKey, false, mintInfo.programId);
const sellerBal = (await getAccount(connection, sellerAta, 'confirmed', mintInfo.programId)).amount;
const amount = (sellerBal * 4n) / 5n;
const buyerAta = await getOrCreateAssociatedTokenAccount(
  connection, payer, cfg.mint, kps.buyer.publicKey, false, 'confirmed', undefined, mintInfo.programId,
);
await transfer(connection, payer, sellerAta, buyerAta.address, seller, amount, [], undefined, mintInfo.programId);
log(`Verkauf: holder-2 → buyer, ${Number(amount) / 10 ** mintInfo.decimals} Tokens`);
await sleep(2_000);

const snap2 = await engine.snapshot();
await engine.finishRound();
await sleep(2_000);

// --- Prüfung on-chain ---
const solAfter = await lamportsOf();
const s = engine.state;
const round = s.rounds[0];
const tokens = (raw) => (raw ? (Number(BigInt(raw)) / 10 ** mintInfo.decimals).toLocaleString('de-DE') : '–');
let ok = true;

console.log('\nWallet     Snapshot 1   Snapshot 2   gezählt      erhalten (on-chain)   angespart    Prüfung');
for (const n of names.sort()) {
  const addr = kps[n].publicKey.toBase58();
  const w = s.wallets[addr];
  const paidNow = BigInt(w?.paid ?? 0) - paidBefore[n];
  const received = solAfter[n] - solBefore[n];
  const match = received === paidNow;
  if (!match) ok = false;
  const excluded = s.lastSnapshot.excluded.find((e) => e.owner === addr);
  console.log(
    `${n.padEnd(10)} ${tokens(snap1.balances[addr] ?? snap1.excluded[addr]?.amount).padStart(10)}   ` +
      `${tokens(snap2.balances[addr] ?? snap2.excluded[addr]?.amount).padStart(10)}   ` +
      `${(excluded ? 'ausgeschl.' : tokens(w?.lastWeight)).padStart(10)}   ` +
      `${formatSol(received, 9).padStart(14)} SOL     ${formatSol(w?.owed ?? 0, 9).padStart(11)}   ${match ? '✓' : '✗ gebucht ' + formatSol(paidNow, 9)}`,
  );
}
for (const sig of round.txs) console.log(`\nTransaktion: https://solscan.io/tx/${sig}?cluster=devnet`);
console.log(
  `\nRunde ${round.id}: ${formatSol(round.potLamports, 9)} SOL zugeteilt, ${formatSol(round.paidLamports, 9)} SOL an ${round.paidWallets} Wallets ausgezahlt.`,
);
console.log(ok ? 'ERGEBNIS: Alle Beträge stimmen on-chain. ✓' : 'ERGEBNIS: Abweichung gefunden! ✗');
process.exit(ok ? 0 : 1);
