// Zeigt den privaten Schlüssel der Auszahl-Wallet, z. B. zum Import in Phantom
// oder für REWARD_WALLET_SECRET beim Cloud-Hosting.
//   npm run wallet:export
import { loadConfig } from '../src/config.js';
import { base58 } from '../src/util.js';
import { c, createPrompter, warn } from './lib/cli.js';

const cfg = loadConfig();
console.log(c.bold('\n=== Privaten Schlüssel der Auszahl-Wallet anzeigen ==='));
console.log(`  Adresse: ${cfg.rewardWallet.toBase58()}`);
console.log(c.yellow('  Wer diesen Schlüssel kennt, kann das gesamte Guthaben nehmen.'));
console.log(c.yellow('  Nie in Chats, Formulare oder Screenshots geben. Niemand vom Support fragt danach.'));
const p = createPrompter();
const a = await p.ask(`Zum Anzeigen ${c.bold('ZEIGEN')} eintippen`);
await p.close();
if (a !== 'ZEIGEN') {
  warn('Abgebrochen.');
  process.exit(0);
}
console.log(`\n${base58(cfg.rewardKeypair.secretKey)}\n`);
console.log(c.dim('Phantom: Wallet hinzufügen → Privaten Schlüssel importieren → Solana → einfügen.'));
console.log(c.dim('Cloud-Hosting: als Variable REWARD_WALLET_SECRET eintragen. Danach das Fenster schließen.'));
process.exit(0);
