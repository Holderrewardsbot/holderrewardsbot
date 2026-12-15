// Einrichtungs-Assistent: fragt alles ab, prüft es live und schreibt die .env.
//   npm run setup   (oder im Menü Punkt 1)
import fs from 'node:fs';
import path from 'node:path';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { GENESIS, keypairFromSecret } from '../src/config.js';
import { bondingCurveAddress, decodeBondingCurve } from '../src/creator-fees.js';
import { loadMintInfo, takeSnapshot } from '../src/snapshot.js';
import { loadTokenMetadata } from '../src/metadata.js';
import { decimalToRaw } from '../src/util.js';
import { ENV_FILE, ROOT, c, createPrompter, fail, ok, readEnv, shortRpc, timestamp, warn } from './lib/cli.js';

const PUBLIC_RPC = { 'mainnet-beta': 'https://api.mainnet-beta.solana.com', devnet: 'https://api.devnet.solana.com' };
const old = readEnv();
const p = createPrompter();
const step = (n, title) => console.log(`\n${c.bold(c.cyan(`Schritt ${n}/8 · ${title}`))}`);

console.log(c.bold('\n=== Holder Rewards · Einrichtung ==='));
console.log('Enter drückt den Vorschlag in [Klammern]. Nichts wird gesendet, nur die Datei .env geschrieben.');

// ---------- 1. Netz ----------
step(1, 'Netz');
console.log('  1 = Mainnet  (echtes Geld)\n  2 = Devnet   (Testnetz mit Spielgeld)');
const cluster = await p.askValid('Auswahl', old.SOLANA_CLUSTER === 'devnet' && !old.RPC_MAINNET ? '2' : '1', (a) => {
  if (a === '1') return 'mainnet-beta';
  if (a === '2') return 'devnet';
  throw new Error('Bitte 1 oder 2 eingeben.');
});
const isMain = cluster === 'mainnet-beta';
const prev = old.SOLANA_CLUSTER === cluster ? old : {}; // alte Werte nur fürs gleiche Netz vorschlagen

// ---------- 2. RPC ----------
step(2, 'Verbindung zum Solana-Netz (RPC)');
// Gespeicherte Zugänge je Netz (RPC_MAINNET / RPC_DEVNET in der .env) werden vorgeschlagen.
const savedRpc = { 'mainnet-beta': old.RPC_MAINNET ?? '', devnet: old.RPC_DEVNET ?? '' };
const prevRpc = (old.SOLANA_CLUSTER === cluster ? old.SOLANA_RPC_URL ?? '' : '') || savedRpc[cluster];
if (prevRpc) {
  console.log(`  Dein gespeicherter Zugang (${shortRpc(prevRpc)}) ist vorausgefüllt: einfach Enter.`);
} else if (isMain) {
  console.log(
    '  Für den Dauerbetrieb brauchst du einen eigenen, kostenlosen Zugang, z. B. bei Helius:\n' +
      '  helius.dev → kostenlos registrieren → API-Key kopieren → Adresse sieht so aus:\n' +
      `  ${c.dim('https://mainnet.helius-rpc.com/?api-key=DEIN-KEY')}\n` +
      '  Leer lassen = öffentlicher Zugang (reicht zum Ausprobieren, ist aber stark begrenzt).',
  );
}
let connection;
const rpcUrl = await p.askValid('RPC-Adresse', prevRpc, async (a) => {
  const url = a || PUBLIC_RPC[cluster];
  if (!/^https?:\/\//.test(url)) throw new Error('Die Adresse muss mit https:// beginnen.');
  const conn = new Connection(url, 'confirmed');
  let hash;
  try {
    hash = await Promise.race([conn.getGenesisHash(), new Promise((_, r) => setTimeout(() => r(new Error('Zeitüberschreitung')), 15000))]);
  } catch (err) {
    throw new Error(`Keine Verbindung (${String(err.message).split('\n')[0]}). Adresse prüfen.`);
  }
  if (GENESIS[hash] !== cluster) throw new Error(`Diese Adresse gehört zu ${GENESIS[hash] ?? 'einem anderen Netz'}, nicht zu ${cluster}.`);
  connection = conn;
  return a;
});
ok(`Verbunden mit ${cluster} über ${shortRpc(rpcUrl || PUBLIC_RPC[cluster])}`);
if (isMain && !rpcUrl) warn('Öffentlicher RPC: zum Testen okay, für den Dauerbetrieb bitte später einen eigenen eintragen.');

// ---------- 3. Token ----------
step(3, 'Dein Token');
let mintInfo;
let meta = null;
const prevMint = old.SOLANA_CLUSTER === cluster ? old.TOKEN_MINT ?? '' : '';
const mint = await p.askValid('Token-Adresse (Contract / CA)', prevMint, async (a) => {
  let pk;
  try {
    pk = new PublicKey(a);
  } catch {
    throw new Error('Das ist keine gültige Solana-Adresse.');
  }
  mintInfo = await loadMintInfo(connection, pk);
  return pk;
});
meta = await loadTokenMetadata(connection, mint, mintInfo.programId).catch(() => null);
ok(`Token gefunden${meta ? `: ${meta.name} ($${meta.symbol})` : ''} · ${mintInfo.programId.toBase58().startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'}`);

let snap = null;
process.stdout.write(c.dim('  Lese Holder … '));
try {
  snap = await takeSnapshot(connection, mint, mintInfo.programId, { exclude: new Set(), excludeOffCurve: true });
  console.log(`${snap.holders} Holder, ${Object.keys(snap.excluded).length} Programmkonten (Pools/Kurve) automatisch ausgeschlossen.`);
  const top = Object.entries(snap.balances).sort((x, y) => (BigInt(y[1]) > BigInt(x[1]) ? 1 : -1)).slice(0, 5);
  if (top.length) {
    console.log('  Größte Holder (weitere Team-Wallets gleich in Schritt 6 eintragen; die Creator-Wallet erkennt der Bot in Schritt 5):');
    for (const [o, amt] of top) {
      const pct = ((Number(BigInt(amt)) / Number(mintInfo.supply)) * 100).toFixed(2);
      console.log(`    ${o}  ${pct} %`);
    }
  }
} catch (err) {
  console.log(c.yellow(`übersprungen (${String(err.message).split('\n')[0]}). Mit eigenem RPC klappt das.`));
}

const tokenName = await p.ask('Name des Tokens (keine Adresse, einfach Enter)', old.TOKEN_MINT === mint.toBase58() && old.TOKEN_NAME ? old.TOKEN_NAME : meta?.name || 'My Token');
const tokenSymbol = (await p.ask('Symbol (ohne $)', old.TOKEN_MINT === mint.toBase58() && old.TOKEN_SYMBOL ? old.TOKEN_SYMBOL : meta?.symbol || 'TOKEN')).replace(/^\$/, '');

// ---------- 4. Auszahl-Wallet ----------
step(4, 'Auszahl-Wallet (aus ihr werden die Belohnungen bezahlt)');
console.log('  Empfohlen: eine NEUE Wallet nur dafür (Auswahl 1). Nie deine Haupt- oder Creator-Wallet.');
console.log('  Deine Creator-Wallet (mit der du den Coin erstellt hast) kommt erst im nächsten Schritt.');
const walletRel = isMain ? './wallet/reward-wallet.json' : './devnet/reward-wallet.json';
const walletFile = path.join(ROOT, walletRel);
let reward = null;
let newWallet = false;
if (fs.existsSync(walletFile)) {
  const existing = keypairFromSecret(fs.readFileSync(walletFile, 'utf8'));
  console.log(`  Vorhanden: ${existing.publicKey.toBase58()}`);
  if (await p.yes('Diese Wallet weiter benutzen?', true)) reward = existing;
}
if (!reward) {
  console.log('  1 = neue Wallet erstellen (empfohlen)\n  2 = vorhandenen privaten Schlüssel eingeben (z. B. Export aus Phantom)');
  const choice = await p.askValid('Auswahl', '1', (a) => {
    if (!['1', '2'].includes(a)) throw new Error('Bitte 1 oder 2 eingeben.');
    return a;
  });
  if (choice === '2') {
    reward = await p.askValid('Privater Schlüssel (Base58, nur Enter = doch neue Wallet erstellen)', '', (a) => (a ? keypairFromSecret(a) : null));
  }
  reward ??= Keypair.generate();
  newWallet = true; // wird erst beim Speichern geschrieben
}
const rewardAddr = reward.publicKey.toBase58();
const balance = await connection.getBalance(reward.publicKey).catch(() => 0);
console.log(`  Adresse: ${c.bold(rewardAddr)}  · Guthaben: ${balance / 1e9} SOL`);
if (snap?.balances[rewardAddr]) warn('Diese Wallet hält selbst Tokens. Sie wird automatisch ausgeschlossen.');

// ---------- 5. Creator-Fees ----------
step(5, 'Creator-Fees von pump.fun automatisch abholen');
const creatorRel = isMain ? './wallet/creator-wallet.json' : './devnet/creator-wallet.json';
const creatorFile = path.join(ROOT, creatorRel);
let curve = null;
try {
  const info = await connection.getAccountInfo(bondingCurveAddress(mint));
  if (info) curve = decodeBondingCurve(info.data);
} catch {
  curve = null;
}
let creatorKp = null; // gesetzt = der Bot holt mit dieser Wallet ab
let newCreator = false;
let creatorMode = 'manual'; // manual | key | reward
if (!curve) {
  console.log('  Kein pump.fun-Token: Fees schickst du dann selbst an die Auszahl-Wallet.');
} else if (curve.isHolderReward) {
  warn('Dein Token ist ein pump.fun-„Holder Rewards“-Coin: pump.fun verteilt die Creator-Fees selbst an die Holder.');
  warn('Bei diesem Bot kommt dann nichts von pump.fun an. Nur sinnvoll, wenn du den Topf anders füllst.');
} else if (curve.creator.equals(reward.publicKey)) {
  ok('Die Auszahl-Wallet ist selbst der Creator: Der Bot holt die Fees automatisch ab, kein weiterer Schlüssel nötig.');
  creatorMode = 'reward';
} else {
  console.log(`  Creator laut pump.fun: ${c.bold(curve.creator.toBase58())}`);
  console.log('  Mit dem privaten Schlüssel dieser Wallet holt der Bot die Fees jede Runde ab und legt sie in den Topf.');
  console.log(c.yellow('  Der Schlüssel liegt dann auch beim Hoster. Am besten eine Wallet, die nur für diesen Token da ist.'));
  console.log(c.yellow('  pump.fun sammelt pro Creator-Wallet: Fees anderer Coins dieser Wallet würden mit abgeholt.'));
  let existing = null;
  try {
    if (fs.existsSync(creatorFile)) existing = keypairFromSecret(fs.readFileSync(creatorFile, 'utf8'));
  } catch {
    existing = null;
  }
  if (existing?.publicKey.equals(curve.creator) && (await p.yes('Gespeicherten Creator-Schlüssel weiter benutzen?', true))) {
    creatorKp = existing;
  } else {
    console.log('  1 = privaten Schlüssel der Creator-Wallet eingeben');
    console.log('      pump.fun: Profilbild → Einstellungen → Konto → Wallet exportieren');
    console.log('      Phantom:  Einstellungen → Konto → Privaten Schlüssel anzeigen');
    console.log('  2 = nicht automatisch, ich hole selbst ab');
    const choice = await p.askValid('Auswahl', '1', (a) => {
      if (!['1', '2'].includes(a)) throw new Error('Bitte 1 oder 2 eingeben.');
      return a;
    });
    if (choice === '1') {
      creatorKp = await p.askValid('Privater Schlüssel der Creator-Wallet (Base58, nur Enter = selbst abholen)', '', (a) => {
        if (!a) return null;
        if (a === curve.creator.toBase58()) {
          throw new Error('Das ist die Adresse der Creator-Wallet. Gebraucht wird ihr privater Schlüssel (ca. 88 Zeichen, siehe oben).');
        }
        const kp = keypairFromSecret(a);
        if (!kp.publicKey.equals(curve.creator)) {
          throw new Error(`Dieser Schlüssel gehört zu ${kp.publicKey.toBase58()}, der Creator ist aber ${curve.creator.toBase58()}.`);
        }
        return kp;
      });
      newCreator = Boolean(creatorKp);
    }
  }
  if (creatorKp) {
    ok('Passt: Der Bot holt die Creator-Fees jede Runde ab. Die Creator-Wallet bekommt selbst keine Belohnung.');
    creatorMode = 'key';
  }
}

// ---------- 6. Ausschlüsse ----------
step(6, 'Wallets, die nichts bekommen sollen');
console.log('  Deine Dev-Wallet, Team-Wallets, Börsen. Mehrere mit Komma trennen. Pools und Bonding Curve erkennt der Bot selbst.');
const prevExclude = old.TOKEN_MINT === mint.toBase58() ? old.EXCLUDE_WALLETS ?? '' : '';
const exclude = await p.askValid('Adressen', prevExclude, (a) => {
  const list = a.split(',').map((s) => s.trim()).filter(Boolean);
  for (const x of list) {
    try {
      new PublicKey(x);
    } catch {
      throw new Error(`Keine gültige Adresse: ${x}`);
    }
  }
  return list.join(',');
});

// ---------- 7. Regeln ----------
step(7, 'Regeln');
const num = (min, max) => (a) => {
  const n = Number(a.replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Bitte eine Zahl zwischen ${min} und ${max}.`);
  return String(n);
};
const roundMinutes = await p.askValid('Alle wie viele Minuten auszahlen?', prev.ROUND_MINUTES ?? (isMain ? '30' : '3'), num(1, 10080));
const snapshots = await p.askValid('Zufällige Snapshots pro Runde', prev.SNAPSHOTS_PER_ROUND ?? (Number(roundMinutes) >= 20 ? '4' : '2'), num(1, 48));
const percent = await p.askValid('Wie viel % des Topfs pro Runde verteilen?', prev.DISTRIBUTE_PERCENT ?? '100', num(1, 100));
const minBalance = await p.askValid(`Mindestbestand in ${tokenSymbol}-Tokens (0 = alle)`, prev.MIN_TOKEN_BALANCE ?? '0', (a) => {
  decimalToRaw(a.replace(',', '.'), mintInfo.decimals);
  return a.replace(',', '.');
});
const reserve = await p.askValid('Reserve in SOL für Netzwerkgebühren', prev.RESERVE_SOL ?? (isMain ? '0.02' : '0.01'), num(0, 1000));
const minPayout = await p.askValid('Kleinste Auszahlung in SOL (darunter wird angespart)', prev.MIN_PAYOUT_SOL ?? '0.0001', num(0, 1000));

// ---------- 8. Webseite ----------
step(8, 'Webseite (alles optional, "-" = leer lassen)');
const urlCheck = (a) => {
  if (a === '-' || a === '') return '';
  let u;
  try {
    u = new URL(a.startsWith('http') ? a : `https://${a}`);
  } catch {
    throw new Error('Keine gültige Internetadresse.');
  }
  if (u.protocol !== 'https:') throw new Error('Bitte eine https://-Adresse.');
  return u.toString();
};
const sameToken = old.TOKEN_MINT === mint.toBase58();
const linkBuy = await p.askValid('Kaufen-Link', sameToken && old.LINK_BUY ? old.LINK_BUY : isMain ? `https://pump.fun/coin/${mint.toBase58()}` : '-', urlCheck);
// Projekt-Links bleiben auch beim ersten Token nach dem Vorstart (vorher kein TOKEN_MINT) erhalten.
const keepLinks = sameToken || !old.TOKEN_MINT;
const linkX = await p.askValid('X / Twitter', keepLinks ? old.LINK_X ?? '' : '', urlCheck);
const linkTg = await p.askValid('Telegram', keepLinks ? old.LINK_TELEGRAM ?? '' : '', urlCheck);
const linkWeb = await p.askValid('Eigene Webseite', keepLinks ? old.LINK_WEBSITE ?? '' : '', urlCheck);
const port = await p.askValid('Port der Webseite', old.PORT ?? '3000', num(1, 65535));

// ---------- Zusammenfassung ----------
// Gleicher Token wie vorher → gleichen Datenordner behalten (sonst wären Verlauf und angesparte Beträge weg).
const dataDir =
  prev.TOKEN_MINT === mint.toBase58() && prev.DATA_DIR ? prev.DATA_DIR : `./data/${isMain ? 'mainnet' : 'devnet'}-${mint.toBase58().slice(0, 8)}`;
console.log(`\n${c.bold('Zusammenfassung')}`);
console.log(`  Netz            ${isMain ? c.yellow('MAINNET (echtes Geld)') : 'Devnet (Spielgeld)'}`);
console.log(`  Token           ${tokenName} ($${tokenSymbol})  ${mint.toBase58()}`);
console.log(`  Auszahl-Wallet  ${rewardAddr}`);
console.log(
  `  Creator-Fees    ${
    { key: `automatisch über ${creatorKp?.publicKey.toBase58()}`, reward: 'automatisch (Auszahl-Wallet ist der Creator)', manual: 'selbst abholen' }[creatorMode]
  }`,
);
console.log(`  Ausgeschlossen  ${exclude || '–'} (+ Pools/Kurve${creatorKp ? '/Creator-Wallet' : ''} automatisch)`);
console.log(`  Regeln          alle ${roundMinutes} Min · ${percent} % des Topfs · ${snapshots} Snapshots · Mindestbestand ${minBalance}`);
console.log(`  Start-Modus     ${isMain ? 'TESTMODUS (rechnet, sendet nichts). Live schaltest du danach im Menü.' : 'Live auf dem Devnet'}`);
if (!(await p.yes('Speichern?', true))) {
  console.log('Nichts gespeichert.');
  await p.close();
  process.exit(0);
}

if (newWallet) {
  fs.mkdirSync(path.dirname(walletFile), { recursive: true });
  if (fs.existsSync(walletFile)) {
    const bak = `${walletFile}.backup-${timestamp()}`;
    fs.renameSync(walletFile, bak);
    warn(`Alte Wallet-Datei gesichert als ${path.relative(ROOT, bak)} (nicht löschen, falls noch Geld darauf ist).`);
  }
  fs.writeFileSync(walletFile, JSON.stringify(Array.from(reward.secretKey)));
  ok(`Neue Auszahl-Wallet gespeichert in ${walletRel}`);
}
if (newCreator) {
  fs.mkdirSync(path.dirname(creatorFile), { recursive: true });
  if (fs.existsSync(creatorFile)) fs.renameSync(creatorFile, `${creatorFile}.backup-${timestamp()}`);
  fs.writeFileSync(creatorFile, JSON.stringify(Array.from(creatorKp.secretKey)));
  ok(`Creator-Schlüssel gespeichert in ${creatorRel}`);
}
if (fs.existsSync(ENV_FILE)) {
  const bak = `${ENV_FILE}.backup-${timestamp()}`;
  fs.copyFileSync(ENV_FILE, bak);
  console.log(c.dim(`  Alte Einstellungen gesichert: ${path.basename(bak)}`));
}
const env = `# Erstellt vom Einrichtungs-Assistenten (npm run setup) am ${new Date().toLocaleString('de-DE')}
# Geheim! Nicht teilen, nicht hochladen.

SOLANA_CLUSTER=${cluster}
SOLANA_RPC_URL=${rpcUrl}
ALLOW_MAINNET=${isMain}
# Gespeicherte Zugänge, werden beim nächsten Einrichten vorgeschlagen
RPC_MAINNET=${(isMain && rpcUrl) || savedRpc['mainnet-beta']}
RPC_DEVNET=${(!isMain && rpcUrl) || savedRpc.devnet}

TOKEN_MINT=${mint.toBase58()}
TOKEN_NAME="${tokenName.replace(/["\r\n]/g, '')}"
TOKEN_SYMBOL=${tokenSymbol}
TOKEN_IMAGE_URL=${meta?.image || (prev.TOKEN_MINT === mint.toBase58() ? prev.TOKEN_IMAGE_URL ?? '' : '')}

REWARD_WALLET_KEYPAIR=${walletRel}
# Creator-Wallet: der Bot holt damit jede Runde die pump.fun-Creator-Fees ab (leer = selbst abholen)
CREATOR_WALLET_KEYPAIR=${creatorKp ? creatorRel : ''}
EXCLUDE_WALLETS=${exclude}
EXCLUDE_OFF_CURVE=true

ROUND_MINUTES=${roundMinutes}
SNAPSHOTS_PER_ROUND=${snapshots}
WEIGHT_MODE=min
DISTRIBUTE_PERCENT=${percent}
RESERVE_SOL=${reserve}
MIN_TOKEN_BALANCE=${minBalance}
MIN_PAYOUT_SOL=${minPayout}

LINK_BUY=${linkBuy}
LINK_X=${linkX}
LINK_TELEGRAM=${linkTg}
LINK_WEBSITE=${linkWeb}

# true = Testmodus: rechnet alles, sendet nichts. Umschalten im Menü (Punkt 5).
DRY_RUN=${isMain}
TRANSFERS_PER_TX=18
PRIORITY_FEE_MICROLAMPORTS=10000
PORT=${port}
RUN_SERVER=true
DATA_DIR=${dataDir}
`;
fs.writeFileSync(ENV_FILE, env);
ok('Einstellungen gespeichert (.env).');

console.log(`\n${c.bold('So geht es weiter:')}`);
let n = 1;
if (isMain) {
  console.log(`  ${n++}. ${c.bold('Sichere den Ordner wallet/')} (z. B. auf einen USB-Stick). Wer ihn hat, hat das Geld.`);
  if (creatorMode === 'key') {
    console.log(`     Auszahl-Wallet: ${c.bold(rewardAddr)}`);
    console.log('     Einzahlen ist nicht nötig: Der Bot holt die Creator-Fees jede Runde selbst ab. Die Gebühr für die');
    console.log('     erste Abholung zahlt die Creator-Wallet (sie braucht dafür ca. 0,002 SOL), danach zahlt der Topf selbst.');
  } else {
    console.log(`  ${n++}. Schicke etwas SOL an die Auszahl-Wallet (Reserve für Gebühren, z. B. 0,05):\n       ${c.bold(rewardAddr)}`);
    if (creatorMode === 'manual') console.log('     Creator-Gebühren von pump.fun: dort abholen und an diese Adresse senden.');
    else console.log('     Die Creator-Fees holt der Bot jede Runde selbst von pump.fun ab.');
  }
}
console.log(`  ${n++}. Menü 2 „Alles prüfen“`);
console.log(`  ${n++}. Menü 3 „Testlauf“: zeigt, wer wie viel bekäme`);
if (isMain) console.log(`  ${n++}. Menü 5 „Live schalten“`);
console.log(`  ${n++}. Menü 4 „Bot + Webseite starten“ → http://localhost:${port}`);
await p.close();
process.exit(0);
