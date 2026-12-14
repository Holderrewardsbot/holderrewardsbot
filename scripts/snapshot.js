// Zeigt die aktuellen Holder eines beliebigen Tokens (nur lesen, sendet nichts).
//   node scripts/snapshot.js <TOKEN_MINT> [--cluster mainnet-beta|devnet] [--rpc URL] [--top 15]
import { Connection, PublicKey } from '@solana/web3.js';
import { loadMintInfo, takeSnapshot } from '../src/snapshot.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const mintArg = args.find((a) => !a.startsWith('--') && !['--cluster', '--rpc', '--top'].includes(args[args.indexOf(a) - 1]));
if (!mintArg) {
  console.log('Aufruf: node scripts/snapshot.js <TOKEN_MINT> [--cluster mainnet-beta|devnet] [--rpc URL] [--top 15]');
  process.exit(1);
}
const cluster = opt('--cluster', 'mainnet-beta');
const rpc = opt('--rpc', cluster === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com');
const top = Number(opt('--top', 15));

const connection = new Connection(rpc, 'confirmed');
const mint = new PublicKey(mintArg);
const { programId, decimals, supply } = await loadMintInfo(connection, mint);
const snap = await takeSnapshot(connection, mint, programId, { exclude: new Set(), excludeOffCurve: true });

const fmt = (raw) => (Number(BigInt(raw)) / 10 ** decimals).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const pct = (raw) => ((Number(BigInt(raw)) / Number(supply)) * 100).toFixed(3) + ' %';

console.log(`Token ${mint.toBase58()} (${programId.toBase58().startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'})`);
console.log(`Token-Konten: ${snap.tokenAccounts} | Holder (Menschen-Wallets): ${snap.holders}`);
console.log('\nAusgeschlossen (Programmkonten wie Bonding Curve / Pool):');
for (const [owner, e] of Object.entries(snap.excluded)) console.log(`  ${owner}  ${fmt(e.amount)}  (${pct(e.amount)})`);
console.log(`\nTop ${top} Holder:`);
Object.entries(snap.balances)
  .sort((a, b) => (BigInt(b[1]) > BigInt(a[1]) ? 1 : -1))
  .slice(0, top)
  .forEach(([owner, amount], i) => console.log(`  ${String(i + 1).padStart(2)}. ${owner}  ${fmt(amount)}  (${pct(amount)})`));
