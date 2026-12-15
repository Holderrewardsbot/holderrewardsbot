// Liest die Einstellungen aus Umgebungsvariablen (.env) und prüft sie.
import fs from 'node:fs';
import path from 'node:path';
import { Keypair, PublicKey } from '@solana/web3.js';
import { base58Decode, solToLamports } from './util.js';

const DEFAULT_RPC = {
  devnet: 'https://api.devnet.solana.com',
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
  testnet: 'https://api.testnet.solana.com',
  localnet: 'http://127.0.0.1:8899',
};

// Adressen, die nie Belohnungen bekommen (Burn-/Systemadressen).
const ALWAYS_EXCLUDED = [
  '11111111111111111111111111111111',
  '1nc1nerator11111111111111111111111111111111',
];

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
}

function num(name, fallback, { min = -Infinity, max = Infinity } = {}) {
  const raw = env(name, String(fallback));
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`${name} muss eine Zahl zwischen ${min} und ${max} sein (ist: "${raw}")`);
  }
  return n;
}

function bool(name, fallback) {
  return ['1', 'true', 'yes', 'ja'].includes(env(name, String(fallback)).toLowerCase());
}

function pubkey(name, value) {
  try {
    return new PublicKey(value);
  } catch {
    throw new Error(`${name} ist keine gültige Solana-Adresse: "${value}"`);
  }
}

export function loadKeypair(file) {
  const full = path.resolve(file);
  if (!fs.existsSync(full)) throw new Error(`Keypair-Datei nicht gefunden: ${full}`);
  return keypairFromSecret(fs.readFileSync(full, 'utf8'));
}

/** Privater Schlüssel als JSON-Zahlenliste ([12,34,…]) oder Base58-Text (Phantom-Export). */
export function keypairFromSecret(secret) {
  const s = String(secret).trim();
  let bytes;
  try {
    bytes = s.startsWith('[') ? Uint8Array.from(JSON.parse(s)) : base58Decode(s);
  } catch {
    throw new Error('Privater Schlüssel hat ein unbekanntes Format (erwartet: [..] oder Base58).');
  }
  if (bytes.length === 32) {
    throw new Error('Das ist eine Wallet-Adresse (öffentlich), kein privater Schlüssel. Ein privater Schlüssel ist ca. 88 Zeichen lang.');
  }
  if (s.length % 2 === 0 && s.length > 20 && s.slice(0, s.length / 2) === s.slice(s.length / 2)) {
    throw new Error('Der Text ist doppelt eingefügt. Bitte genau einmal einfügen.');
  }
  if (bytes.length !== 64) {
    throw new Error(`Das ist kein gültiger privater Schlüssel (${s.length} Zeichen). Er ist ca. 88 Zeichen lang: bitte genau einmal komplett einfügen.`);
  }
  try {
    return Keypair.fromSecretKey(bytes);
  } catch {
    throw new Error('Ungültiger privater Schlüssel (Teile fehlen oder sind doppelt). Bitte neu kopieren und genau einmal einfügen.');
  }
}

function httpsUrl(name) {
  const v = env(name, '');
  if (!v) return '';
  let u;
  try {
    u = new URL(v);
  } catch {
    throw new Error(`${name} ist keine gültige Internetadresse: "${v}"`);
  }
  if (u.protocol !== 'https:') throw new Error(`${name} muss mit https:// beginnen.`);
  return u.toString();
}

/**
 * @param {{ needKeypair?: boolean, allowPrelaunch?: boolean }} opts
 *   needKeypair=false für den reinen Webserver.
 *   allowPrelaunch=true: ohne TOKEN_MINT nicht abbrechen, sondern im Vorstart-Modus laufen (nur Webseite).
 */
export function loadConfig({ needKeypair = true, allowPrelaunch = false } = {}) {
  const cluster = env('SOLANA_CLUSTER', 'devnet');
  if (!DEFAULT_RPC[cluster]) {
    throw new Error(`SOLANA_CLUSTER muss devnet, mainnet-beta, testnet oder localnet sein (ist: "${cluster}")`);
  }

  const mintStr = env('TOKEN_MINT');
  const prelaunch = !mintStr;
  if (prelaunch && !allowPrelaunch) {
    throw new Error('TOKEN_MINT fehlt: Erst den Token erstellen, dann im Menü Punkt 1 (Einrichtung) die Contract-Adresse eintragen.');
  }

  // Schlüssel aus Datei (eigener PC/VPS) oder direkt aus einer Umgebungsvariable (Cloud-Hosting).
  let rewardKeypair = null;
  const keypairFile = env('REWARD_WALLET_KEYPAIR');
  const secret = env('REWARD_WALLET_SECRET');
  if (secret) rewardKeypair = keypairFromSecret(secret);
  else if (keypairFile) rewardKeypair = loadKeypair(keypairFile);
  if (needKeypair && !prelaunch && !rewardKeypair) {
    throw new Error('Auszahl-Wallet fehlt: REWARD_WALLET_KEYPAIR (Datei) oder REWARD_WALLET_SECRET setzen.');
  }
  const rewardAddr = rewardKeypair ? rewardKeypair.publicKey.toBase58() : env('REWARD_WALLET_ADDRESS');
  if (!rewardAddr && !prelaunch) throw new Error('REWARD_WALLET_KEYPAIR oder REWARD_WALLET_ADDRESS muss gesetzt sein.');
  const rewardWallet = rewardAddr ? pubkey('REWARD_WALLET_ADDRESS', rewardAddr) : null;
  if (rewardKeypair && env('REWARD_WALLET_ADDRESS') && env('REWARD_WALLET_ADDRESS') !== rewardAddr) {
    throw new Error('REWARD_WALLET_ADDRESS passt nicht zur Keypair-Datei in REWARD_WALLET_KEYPAIR.');
  }

  // Optional: Creator-Wallet des Tokens, damit der Bot die pump.fun-Creator-Fees selbst abholt.
  let creatorKeypair = null;
  const creatorSecret = env('CREATOR_WALLET_SECRET');
  const creatorFile = env('CREATOR_WALLET_KEYPAIR');
  if (creatorSecret) creatorKeypair = keypairFromSecret(creatorSecret);
  else if (creatorFile) creatorKeypair = loadKeypair(creatorFile);

  const exclude = new Set(ALWAYS_EXCLUDED);
  if (rewardWallet) exclude.add(rewardWallet.toBase58());
  if (creatorKeypair) exclude.add(creatorKeypair.publicKey.toBase58()); // Projekt-Wallet: bekommt keine Belohnung
  for (const a of env('EXCLUDE_WALLETS', '').split(',').map((s) => s.trim()).filter(Boolean)) {
    exclude.add(pubkey('EXCLUDE_WALLETS', a).toBase58());
  }

  const weightMode = env('WEIGHT_MODE', 'min');
  if (!['min', 'avg'].includes(weightMode)) throw new Error('WEIGHT_MODE muss "min" oder "avg" sein.');

  return {
    cluster,
    prelaunch,
    rpcUrl: env('SOLANA_RPC_URL', DEFAULT_RPC[cluster]),
    allowMainnet: bool('ALLOW_MAINNET', false),
    mint: prelaunch ? null : pubkey('TOKEN_MINT', mintStr),
    // Vor dem Launch dürfen Name und Symbol leer sein, die Webseite zeigt dann "Holder Rewards".
    tokenName: env('TOKEN_NAME', prelaunch ? '' : 'My Token'),
    tokenSymbol: env('TOKEN_SYMBOL', prelaunch ? '' : 'TOKEN').replace(/^\$/, ''),
    tokenImage: httpsUrl('TOKEN_IMAGE_URL'),
    links: {
      buy: httpsUrl('LINK_BUY'),
      x: httpsUrl('LINK_X'),
      telegram: httpsUrl('LINK_TELEGRAM'),
      website: httpsUrl('LINK_WEBSITE'),
    },
    rewardKeypair,
    rewardWallet,
    creatorKeypair,
    // true: Creator-Fees bei pump.fun automatisch abholen (Creator-Wallet oder Auszahl-Wallet ist der Creator).
    claimCreatorFees: bool('CLAIM_CREATOR_FEES', true),
    roundMinutes: num('ROUND_MINUTES', 30, { min: 1, max: 60 * 24 * 7 }),
    snapshotsPerRound: num('SNAPSHOTS_PER_ROUND', 4, { min: 1, max: 48 }),
    weightMode,
    distributePercent: num('DISTRIBUTE_PERCENT', 100, { min: 0, max: 100 }),
    reserveLamports: solToLamports(env('RESERVE_SOL', '0.05')),
    minTokenBalance: env('MIN_TOKEN_BALANCE', '0'),
    minPayoutLamports: solToLamports(env('MIN_PAYOUT_SOL', '0.0001')),
    exclude,
    excludeOffCurve: bool('EXCLUDE_OFF_CURVE', true),
    transfersPerTx: num('TRANSFERS_PER_TX', 18, { min: 1, max: 19 }), // 19 = Maximum inkl. Memo (1232 Bytes)
    priorityFeeMicroLamports: num('PRIORITY_FEE_MICROLAMPORTS', 10000, { min: 0, max: 10_000_000 }),
    dryRun: bool('DRY_RUN', false),
    port: num('PORT', 3000, { min: 1, max: 65535 }),
    runServer: bool('RUN_SERVER', true),
    dataDir: path.resolve(env('DATA_DIR', './data')),
  };
}

// Genesis-Hashes der öffentlichen Netze: so erkennt der Bot sicher, mit welchem Netz er spricht.
export const GENESIS = {
  '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d': 'mainnet-beta',
  EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG: 'devnet',
  '4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY': 'testnet',
};

/** Bricht ab, wenn das RPC-Netz nicht zu SOLANA_CLUSTER passt oder Mainnet nicht freigegeben ist. */
export async function assertNetwork(connection, cfg) {
  const hash = await connection.getGenesisHash();
  const actual = GENESIS[hash] ?? 'localnet';
  if (actual !== cfg.cluster) {
    throw new Error(`SOLANA_RPC_URL zeigt auf ${actual}, aber SOLANA_CLUSTER ist ${cfg.cluster}. Bitte angleichen.`);
  }
  if (actual === 'mainnet-beta' && !cfg.allowMainnet) {
    throw new Error('Mainnet ist gesperrt. Erst auf Devnet testen; für echtes Geld ALLOW_MAINNET=true setzen.');
  }
  return actual;
}
