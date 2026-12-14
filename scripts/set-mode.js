// Schaltet zwischen Testmodus (nichts senden) und Live (echte Auszahlungen).
//   npm run live   |   npm run testmode
import fs from 'node:fs';
import { ENV_FILE, c, createPrompter, ok, readEnv, setEnvValues, warn } from './lib/cli.js';

const target = process.argv[2];
if (!['live', 'test'].includes(target)) {
  console.log('Aufruf: node scripts/set-mode.js live|test');
  process.exit(1);
}
if (!fs.existsSync(ENV_FILE)) {
  console.log('Noch keine Einstellungen. Bitte zuerst die Einrichtung ausführen (Menü 1).');
  process.exit(1);
}
const env = readEnv();
const isMain = env.SOLANA_CLUSTER === 'mainnet-beta';

if (target === 'test') {
  setEnvValues({ DRY_RUN: 'true' });
  ok('Testmodus ist an: Der Bot rechnet, sendet aber nichts.');
} else {
  console.log(c.bold(`\nLive schalten${isMain ? c.yellow(' (MAINNET, echtes Geld)') : ' (Devnet)'}`));
  console.log(`  Token:          $${env.TOKEN_SYMBOL} ${env.TOKEN_MINT}`);
  console.log(`  Verteilung:     alle ${env.ROUND_MINUTES} Min · ${env.DISTRIBUTE_PERCENT} % des Topfs`);
  console.log('  Danach zahlt der Bot bei jedem Rundenende automatisch aus der Auszahl-Wallet aus.');
  console.log('  Tipp: vorher Menü 3 (Testlauf) ausführen und das Ergebnis ansehen.');
  const p = createPrompter();
  const answer = await p.ask(`Zum Bestätigen ${c.bold('LIVE')} eintippen`);
  await p.close();
  if (answer !== 'LIVE') {
    warn('Nicht bestätigt, es bleibt alles, wie es war.');
    process.exit(0);
  }
  const updates = { DRY_RUN: 'false' };
  if (isMain) updates.ALLOW_MAINNET = 'true';
  setEnvValues(updates);
  ok('LIVE ist an. Läuft der Bot schon, bitte einmal neu starten (Fenster schließen, Menü 4).');
}
process.exit(0);
