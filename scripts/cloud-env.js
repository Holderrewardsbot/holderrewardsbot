// Gibt alle Einstellungen so aus, dass du sie beim Hoster einfügen kannst
// (Render: "Environment" → "Add from .env"; Railway: "Variables" → "Raw Editor").
// Die Schlüssel kommen als REWARD_WALLET_SECRET (und ggf. CREATOR_WALLET_SECRET) mit, weil es dort keine Datei gibt.
//   npm run cloud:env   (oder im Menü Punkt H)
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { base58 } from '../src/util.js';
import { ROOT, c, createPrompter, readEnv, warn } from './lib/cli.js';

const cfg = loadConfig();
const env = readEnv();
console.log(c.bold('\n=== Einstellungen für den Hoster ==='));
console.log(
  c.yellow(`Enthält den privaten Schlüssel der Auszahl-Wallet${cfg.creatorKeypair ? ', der Creator-Wallet' : ''} und deinen RPC-Key.`),
);
console.log(c.yellow('Nur beim Hoster einfügen, nirgendwo sonst. Nicht in GitHub hochladen.'));
const p = createPrompter();
const a = await p.ask(`Zum Anzeigen ${c.bold('ZEIGEN')} eintippen`);
await p.close();
if (a !== 'ZEIGEN') {
  warn('Abgebrochen.');
  process.exit(0);
}

// Datei-Pfade und Ports gelten beim Hoster nicht; der Hoster setzt PORT selbst.
const skip = new Set(['REWARD_WALLET_KEYPAIR', 'CREATOR_WALLET_KEYPAIR', 'DATA_DIR', 'PORT', 'RPC_MAINNET', 'RPC_DEVNET']);
const lines = Object.entries(env)
  .filter(([k, v]) => !skip.has(k) && v !== '')
  .map(([k, v]) => `${k}=${v}`);
lines.push(`REWARD_WALLET_SECRET=${base58(cfg.rewardKeypair.secretKey)}`);
if (cfg.creatorKeypair) lines.push(`CREATOR_WALLET_SECRET=${base58(cfg.creatorKeypair.secretKey)}`);
const text = lines.join('\n');
console.log(`\n${text}\n`);

// Zusätzlich als Datei, falls Kopieren aus dem Fenster schwierig ist (liegt im geheimen wallet-Ordner).
const out = path.join(ROOT, 'wallet', 'hoster-einstellungen.txt');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `${text}\n`);
console.log(c.dim(`Auch gespeichert in: wallet/hoster-einstellungen.txt (nach dem Einfügen löschen).`));
console.log(c.dim('Render: Service → Environment → "Add from .env" → alles einfügen → Save.'));
console.log(c.dim('Railway mit Volume: zusätzlich DATA_DIR=/data setzen.'));
process.exit(0);
