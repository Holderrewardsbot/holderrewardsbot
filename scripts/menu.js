// Startmenü: alles per Zahl auswählen. Windows: Doppelklick auf START.bat
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ENV_FILE, ROOT, c, createPrompter, readEnv } from './lib/cli.js';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 6)) {
  console.log(`Node.js ${process.versions.node} ist zu alt. Bitte die aktuelle LTS-Version von https://nodejs.org installieren.`);
  process.exit(1);
}

let child = null;
process.on('SIGINT', () => {
  if (!child) process.exit(0); // im Menü: beenden; sonst kümmert sich das gestartete Programm darum
});

function run(script, args = [], { env = true } = {}) {
  const useEnv = env && fs.existsSync(ENV_FILE);
  const argv = [...(useEnv ? ['--env-file=.env'] : []), path.join(ROOT, script), ...args];
  return new Promise((resolve) => {
    child = spawn(process.execPath, argv, { cwd: ROOT, stdio: 'inherit' });
    child.on('exit', (code) => {
      child = null;
      resolve(code);
    });
  });
}

function status() {
  if (!fs.existsSync(ENV_FILE)) return c.yellow('Noch nicht eingerichtet → Punkt 1');
  const e = readEnv();
  const net = e.SOLANA_CLUSTER === 'mainnet-beta' ? c.yellow('MAINNET') : e.SOLANA_CLUSTER || '?';
  if (!e.TOKEN_MINT) return `${net} · ${c.yellow('Vorstart: noch kein Token → nach dem Erstellen Punkt 1')}`;
  const mode = e.DRY_RUN === 'false' ? c.green('LIVE') : c.yellow('TESTMODUS');
  return `${net} · $${e.TOKEN_SYMBOL || '?'} · ${mode}`;
}

const ITEMS = [
  ['1', 'Einrichten / Einstellungen ändern', () => run('scripts/setup.js', [], { env: false })],
  ['2', 'Alles prüfen', () => run('scripts/check.js')],
  ['3', 'Testlauf: eine Runde berechnen, nichts senden', () => run('scripts/run-round.js', ['--dry-run'])],
  ['4', 'Bot + Webseite starten (Beenden: Strg+C)', () => run('src/index.js')],
  ['5', () => (readEnv().DRY_RUN === 'false' ? 'Testmodus einschalten (Auszahlungen stoppen)' : 'LIVE schalten (echte Auszahlungen)'),
    () => run('scripts/set-mode.js', [readEnv().DRY_RUN === 'false' ? 'test' : 'live'])],
  ['6', 'Nur Webseite starten (ohne Bot)', () => run('src/server.js')],
  ['7', 'SOL aus der Auszahl-Wallet abziehen', () => run('scripts/withdraw.js')],
  ['8', 'Privaten Schlüssel anzeigen (Backup / Phantom)', () => run('scripts/wallet-export.js')],
  ['9', 'Demo-Webseite mit Beispieldaten', () => run('scripts/demo.js', [], { env: false })],
  ['C', 'Creator-Schlüssel eintragen (pump.fun-Fees automatisch abholen)', () => run('scripts/creator-key.js')],
  ['H', 'Hosting: Einstellungen zum Einfügen beim Hoster (Render)', () => run('scripts/cloud-env.js')],
  ['0', 'Beenden', null],
];

for (;;) {
  console.log(`\n${c.bold('=== Holder Rewards ===')}   ${status()}\n`);
  for (const [key, label] of ITEMS) console.log(`  ${c.bold(key)}  ${typeof label === 'function' ? label() : label}`);
  const p = createPrompter();
  const choice = await p.ask('\nAuswahl');
  await p.close();
  const item = ITEMS.find(([k]) => k === choice.toUpperCase());
  if (!item) continue;
  if (!item[2]) break;
  const needsEnv = !['1', '9'].includes(choice);
  if (needsEnv && !fs.existsSync(ENV_FILE)) {
    console.log(c.yellow('\nBitte zuerst Punkt 1 (Einrichten) ausführen.'));
    continue;
  }
  console.log('');
  await item[2]();
  const p2 = createPrompter();
  await p2.ask(c.dim('\nWeiter mit Enter'));
  await p2.close();
}
process.exit(0);
