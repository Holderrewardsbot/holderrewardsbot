// Trägt nur den Schlüssel der Creator-Wallet ein (Menü C), ohne die ganze Einrichtung.
// Damit holt der Bot die pump.fun-Creator-Fees jede Runde selbst ab.
//   node --env-file=.env scripts/creator-key.js
import fs from 'node:fs';
import path from 'node:path';
import { Connection } from '@solana/web3.js';
import { keypairFromSecret, loadConfig } from '../src/config.js';
import { bondingCurveAddress, decodeBondingCurve } from '../src/creator-fees.js';
import { ROOT, c, createPrompter, fail, ok, setEnvValues, timestamp, warn } from './lib/cli.js';

let cfg;
try {
  cfg = loadConfig();
} catch (err) {
  fail(err.message);
  process.exit(1);
}
if (!cfg.mint) {
  fail('Noch kein Token eingetragen. Bitte zuerst Menü 1 (Einrichten).');
  process.exit(1);
}
const isMain = cfg.cluster === 'mainnet-beta';
const connection = new Connection(cfg.rpcUrl, 'confirmed');
const info = await connection.getAccountInfo(bondingCurveAddress(cfg.mint)).catch(() => null);
if (!info) {
  fail('Für diesen Token gibt es keine pump.fun-Bonding-Curve (oder keine Verbindung). Token-Adresse in Menü 1 prüfen.');
  process.exit(1);
}
const curve = decodeBondingCurve(info.data);

console.log(c.bold('\nCreator-Schlüssel eintragen'));
console.log(`  Token:    ${cfg.mint.toBase58()}`);
console.log(`  Creator:  ${c.bold(curve.creator.toBase58())}`);
if (curve.isHolderReward) {
  warn('Das ist ein pump.fun-„Holder Rewards“-Coin: pump.fun verteilt die Fees selbst, hier gibt es nichts abzuholen.');
  process.exit(0);
}
if (curve.creator.equals(cfg.rewardWallet)) {
  ok('Die Auszahl-Wallet ist selbst der Creator: Kein weiterer Schlüssel nötig.');
  process.exit(0);
}
console.log('\n  Gebraucht wird der PRIVATE Schlüssel dieser Wallet (ca. 88 Zeichen, nicht die Adresse oben):');
console.log('    pump.fun: Profilbild → Einstellungen → Konto → Wallet exportieren');
console.log('    Phantom:  Einstellungen → Konto → Privaten Schlüssel anzeigen');
console.log(c.yellow('  Einmal mit Rechtsklick einfügen, dann Enter. Nur Enter = abbrechen.\n'));

const p = createPrompter();
const kp = await p.askValid('Privater Schlüssel der Creator-Wallet', '', (a) => {
  if (!a) return null;
  if (a === curve.creator.toBase58()) {
    throw new Error('Das ist die Adresse der Creator-Wallet. Gebraucht wird ihr privater Schlüssel (siehe oben).');
  }
  const k = keypairFromSecret(a);
  if (!k.publicKey.equals(curve.creator)) {
    throw new Error(`Dieser Schlüssel gehört zu ${k.publicKey.toBase58()}, der Creator ist aber ${curve.creator.toBase58()}.`);
  }
  return k;
});
await p.close();
if (!kp) {
  warn('Abgebrochen, nichts geändert.');
  process.exit(0);
}

const rel = isMain ? './wallet/creator-wallet.json' : './devnet/creator-wallet.json';
const file = path.join(ROOT, rel);
fs.mkdirSync(path.dirname(file), { recursive: true });
if (fs.existsSync(file)) fs.renameSync(file, `${file}.backup-${timestamp()}`);
fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)));
setEnvValues({ CREATOR_WALLET_KEYPAIR: rel });
ok(`Passt: gespeichert in ${rel}. Der Bot holt die Creator-Fees jetzt jede Runde selbst ab.`);
console.log(c.dim('  Der Schlüssel steht oben noch sichtbar: dieses Fenster später schließen, keinen Screenshot davon teilen.'));
console.log('  Weiter: Menü 2 (prüfen) → 3 (Testlauf) → 5 (LIVE) → H (für Render).');
process.exit(0);
