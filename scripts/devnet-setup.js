// Baut auf dem Solana DEVNET (Testnetz, Spielgeld) eine komplette Testumgebung:
// Auszahl-Wallet, Test-Token, mehrere Holder, einen "Pool" (PDA) und eine Dev-Wallet.
// Mehrfach ausführbar: Vorhandenes wird wiederverwendet.
//
//   npm run devnet:setup
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from '@solana/web3.js';
import { createMint, getAccount, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token';
import { GENESIS } from '../src/config.js';
import { sleep } from '../src/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'devnet');
const RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const DECIMALS = 6;

// Name -> Tokens. "pool" gehört einer PDA (wie Bonding Curve / Pool), "dev" kommt auf die Ausschlussliste.
const HOLDERS = {
  'holder-1': 400_000,
  'holder-2': 250_000,
  'holder-3': 150_000,
  'holder-4': 60_000,
  'holder-5': 3_000, // bekommt so wenig, dass es angespart wird (leere Wallet, Solana-Rent-Regel)
  'holder-6': 50, // unter MIN_TOKEN_BALANCE=100 -> keine Belohnung
  dev: 200_000,
};
const POOL_TOKENS = 1_000_000;

function keypair(file) {
  const full = path.join(DIR, file);
  if (fs.existsSync(full)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(full, 'utf8'))));
  const kp = Keypair.generate();
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

async function airdrop(connection, pubkey, sol) {
  for (const amount of [sol, sol / 2]) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const sig = await connection.requestAirdrop(pubkey, Math.round(amount * LAMPORTS_PER_SOL));
        const bh = await connection.getLatestBlockhash();
        await connection.confirmTransaction({ signature: sig, ...bh }, 'confirmed');
        console.log(`  Airdrop ${amount} SOL erhalten.`);
        return true;
      } catch (err) {
        const msg = String(err.message).split('\n')[0];
        if (/410|faucet is closed/i.test(msg)) {
          console.log('  Der RPC-Faucet ist auf diesem Netz geschlossen.');
          return false;
        }
        console.log(`  Airdrop-Versuch fehlgeschlagen: ${msg}`);
        await sleep(2000 * attempt);
      }
    }
  }
  return false;
}

const connection = new Connection(RPC, 'confirmed');
const genesis = await connection.getGenesisHash();
if (GENESIS[genesis] !== 'devnet') {
  console.error(`Abbruch: ${RPC} ist nicht das Devnet. Dieses Skript läuft nur auf dem Testnetz.`);
  process.exit(1);
}

console.log('1) Auszahl-Wallet');
const reward = keypair('reward-wallet.json');
console.log(`  Adresse: ${reward.publicKey.toBase58()}`);
let balance = await connection.getBalance(reward.publicKey);
console.log(`  Kontostand: ${balance / LAMPORTS_PER_SOL} SOL`);
// 0.1 Devnet-SOL reichen: ca. 0.02 für Token und Konten, der Rest für Auszahlungen.
if (balance < 0.08 * LAMPORTS_PER_SOL) {
  console.log('  Versuche Devnet-SOL (Spielgeld) per RPC-Faucet …');
  await airdrop(connection, reward.publicKey, 1);
  balance = await connection.getBalance(reward.publicKey);
  if (balance < 0.08 * LAMPORTS_PER_SOL) {
    console.error(
      '\nDie Auszahl-Wallet braucht mindestens 0.1 Devnet-SOL (Spielgeld).\n' +
        `Adresse: ${reward.publicKey.toBase58()}\n` +
        'Möglichkeiten (Stand Dez. 2026):\n' +
        '  - https://faucet.solana.com      (Netz "Devnet", teils GitHub nötig)\n' +
        '  - https://www.devnetfaucet.org   (GitHub-Anmeldung)\n' +
        '  - https://0tx.io/drip            (0.1 SOL/Tag ohne Anmeldung, per HTTP-Aufruf)\n' +
        'Danach dieses Skript einfach noch einmal starten.',
    );
    process.exit(1);
  }
}

console.log('2) Test-Token');
const mintKp = keypair('mint.json');
let mint = mintKp.publicKey;
if (!(await connection.getAccountInfo(mint))) {
  mint = await createMint(connection, reward, reward.publicKey, null, DECIMALS, mintKp);
  console.log(`  Neu erstellt: ${mint.toBase58()}`);
} else {
  console.log(`  Vorhanden: ${mint.toBase58()}`);
}

console.log('3) Holder mit Tokens versorgen');
async function ensureBalance(owner, tokens, label, offCurve = false) {
  const ata = await getOrCreateAssociatedTokenAccount(connection, reward, mint, owner, offCurve);
  const current = (await getAccount(connection, ata.address)).amount;
  const target = BigInt(tokens) * 10n ** BigInt(DECIMALS);
  if (current < target) await mintTo(connection, reward, mint, ata.address, reward, target - current);
  console.log(`  ${label.padEnd(9)} ${owner.toBase58()}  ${tokens.toLocaleString('de-DE')} Tokens`);
}

const wallets = {};
for (const [name, tokens] of Object.entries(HOLDERS)) {
  const kp = keypair(path.join('holders', `${name}.json`));
  wallets[name] = kp.publicKey.toBase58();
  await ensureBalance(kp.publicKey, tokens, name);
}
const pool = PublicKey.findProgramAddressSync([Buffer.from('fake-pool'), mint.toBuffer()], SystemProgram.programId)[0];
await ensureBalance(pool, POOL_TOKENS, 'pool(PDA)', true);

const envFile = path.join(ROOT, '.env');
const env = `# Devnet-Testkonfiguration (erstellt von scripts/devnet-setup.js)
SOLANA_CLUSTER=devnet
SOLANA_RPC_URL=${RPC}
TOKEN_MINT=${mint.toBase58()}
TOKEN_NAME=Devnet Test Token
TOKEN_SYMBOL=TEST
REWARD_WALLET_KEYPAIR=./devnet/reward-wallet.json
EXCLUDE_WALLETS=${wallets.dev}
ROUND_MINUTES=3
SNAPSHOTS_PER_ROUND=2
WEIGHT_MODE=min
DISTRIBUTE_PERCENT=50
RESERVE_SOL=0.01
MIN_TOKEN_BALANCE=100
MIN_PAYOUT_SOL=0.0001
PRIORITY_FEE_MICROLAMPORTS=1000
DATA_DIR=./data-devnet
PORT=3000
`;
if (fs.existsSync(envFile)) {
  fs.writeFileSync(path.join(ROOT, '.env.devnet'), env);
  console.log('\n.env gibt es schon: Devnet-Werte stehen in .env.devnet (bei Bedarf übernehmen).');
} else {
  fs.writeFileSync(envFile, env);
  console.log('\n.env für das Devnet geschrieben.');
}

console.log(`
Fertig. Auszahl-Wallet: ${(await connection.getBalance(reward.publicKey)) / LAMPORTS_PER_SOL} SOL (Devnet)
Nächste Schritte:
  npm run round:dry   → zeigt, wer wie viel bekäme (sendet nichts)
  npm run round       → eine Runde sofort ausführen und auszahlen (Devnet)
  npm start           → Bot + Webseite dauerhaft (http://localhost:3000)`);
