// Kleine Helfer für Eingaben im Terminal und für die .env-Datei.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENV_FILE = path.join(ROOT, '.env');

const tty = Boolean(process.stdout.isTTY);
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = {
  bold: paint('1'),
  dim: paint('2'),
  green: paint('32'),
  yellow: paint('33'),
  red: paint('31'),
  cyan: paint('36'),
};
export const ok = (msg) => console.log(`${c.green('✓')} ${msg}`);
export const warn = (msg) => console.log(`${c.yellow('!')} ${msg}`);
export const fail = (msg) => console.log(`${c.red('✗')} ${msg}`);

/** Fragt Zeile für Zeile; funktioniert auch, wenn Eingaben per Pipe kommen. */
export function createPrompter() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  rl.on('SIGINT', () => {
    console.log('\nAbgebrochen.');
    process.exit(130);
  });
  const lines = rl[Symbol.asyncIterator]();

  async function ask(question, def = '') {
    const hint = def !== '' && def !== undefined ? c.dim(` [${maskSecrets(def)}]`) : '';
    process.stdout.write(`${question}${hint}: `);
    const { value, done } = await lines.next();
    if (done) {
      console.log('\nEingabe beendet.');
      process.exit(1);
    }
    if (!process.stdin.isTTY) process.stdout.write(`${value}\n`);
    const v = String(value ?? '').replace(/[﻿​]/g, '').trim();
    return v === '' ? String(def ?? '') : v;
  }

  /** Fragt so lange, bis check() keinen Fehler wirft. check gibt den (umgewandelten) Wert zurück. */
  async function askValid(question, def, check) {
    for (;;) {
      const answer = await ask(question, def);
      try {
        return await check(answer);
      } catch (err) {
        fail(err.message);
      }
    }
  }

  async function yes(question, def = true) {
    const a = (await ask(`${question} (j/n)`, def ? 'j' : 'n')).toLowerCase();
    return ['j', 'ja', 'y', 'yes'].includes(a);
  }

  // Kurz warten, bis Windows die Eingabe wirklich freigegeben hat (sonst stürzt Node beim Beenden ab).
  const close = () => {
    rl.close();
    return new Promise((r) => setTimeout(r, 150));
  };
  return { ask, askValid, yes, close };
}

/** Liest KEY=VALUE aus einer .env-Datei. */
export function readEnv(file = ENV_FILE) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Ändert einzelne Werte in der .env, ohne den Rest (und Kommentare) anzufassen. */
export function setEnvValues(updates, file = ENV_FILE) {
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  const done = new Set();
  const next = lines.map((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m && m[1] in updates) {
      done.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(updates)) if (!done.has(k)) next.push(`${k}=${v}`);
  fs.writeFileSync(file, next.join('\n'));
}

/** Versteckt API-Keys in Adressen, wenn sie als Vorschlag angezeigt werden. */
export function maskSecrets(s) {
  return String(s).replace(/((?:api[-_]?key|token)=)([^&\s]{4})[^&\s]*/gi, '$1$2…');
}

export function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

export function shortRpc(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
