// Holt SOL aus der Auszahl-Wallet zurück (z. B. wenn du das Projekt beendest).
//   npm run withdraw   (oder im Menü Punkt 7)
import { Connection, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { assertNetwork, loadConfig } from '../src/config.js';
import { acquireLock, loadState, statePath } from '../src/store.js';
import { formatSol, solToLamports, sumBig } from '../src/util.js';
import { c, createPrompter, fail, ok, warn } from './lib/cli.js';

const FEE = 5_000n;
const cfg = loadConfig();
try {
  acquireLock(cfg.dataDir); // verhindert Abheben, während der Bot gerade auszahlt
} catch {
  fail('Der Bot läuft gerade. Bitte zuerst beenden (Fenster schließen), dann erneut versuchen.');
  process.exit(1);
}
const connection = new Connection(cfg.rpcUrl, 'confirmed');
await assertNetwork(connection, cfg);

const state = loadState(statePath(cfg.dataDir), cfg.mint.toBase58(), cfg.cluster);
const owed = sumBig(Object.values(state.wallets).map((w) => w.owed));
const balance = BigInt(await connection.getBalance(cfg.rewardWallet, 'confirmed'));

console.log(c.bold(`\n=== SOL aus der Auszahl-Wallet abziehen (${cfg.cluster}) ===`));
console.log(`  Auszahl-Wallet: ${cfg.rewardWallet.toBase58()}`);
console.log(`  Guthaben:       ${formatSol(balance, 9)} SOL`);
if (owed > 0n) warn(`${formatSol(owed, 9)} SOL davon sind Holdern schon zugeteilt (angespart, noch nicht gezahlt).`);
if (balance <= FEE) {
  fail('Nichts abzuheben.');
  process.exit(0);
}

const p = createPrompter();
const to = await p.askValid('Ziel-Adresse (deine Wallet)', '', (a) => {
  let pk;
  try {
    pk = new PublicKey(a);
  } catch {
    throw new Error('Das ist keine gültige Solana-Adresse.');
  }
  if (pk.equals(cfg.rewardWallet)) throw new Error('Das ist die Auszahl-Wallet selbst.');
  return pk;
});
const max = balance - FEE;
const amount = await p.askValid(`Betrag in SOL oder "alles" (max. ${formatSol(max, 9)})`, 'alles', (a) => {
  if (a.toLowerCase() === 'alles') return max;
  const v = solToLamports(a.replace(',', '.'));
  if (v <= 0n || v > max) throw new Error(`Bitte einen Betrag zwischen 0 und ${formatSol(max, 9)}.`);
  return v;
});

console.log(`\n  Sende ${c.bold(formatSol(amount, 9) + ' SOL')} an ${c.bold(to.toBase58())}`);
if (cfg.cluster === 'mainnet-beta') console.log(c.yellow('  MAINNET: Das ist echtes Geld und kann nicht rückgängig gemacht werden.'));
const confirm = await p.ask(`Zum Bestätigen ${c.bold('JA')} eintippen`);
await p.close();
if (confirm !== 'JA') {
  warn('Abgebrochen, nichts gesendet.');
  process.exit(0);
}

try {
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: cfg.rewardWallet, toPubkey: to, lamports: amount }));
  const sig = await sendAndConfirmTransaction(connection, tx, [cfg.rewardKeypair], { commitment: 'confirmed' });
  ok(`Gesendet. https://solscan.io/tx/${sig}${cfg.cluster === 'mainnet-beta' ? '' : `?cluster=${cfg.cluster}`}`);
  if (owed > 0n && amount > balance - owed - FEE) {
    warn('Angesparte Holder-Beträge sind jetzt nicht mehr gedeckt. Sie werden ausgezahlt, sobald wieder genug SOL da ist.');
  }
} catch (err) {
  fail(`Fehlgeschlagen: ${String(err.message).split('\n')[0]}`);
  process.exit(1);
}
process.exit(0);
