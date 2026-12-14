// Lädt die Auszahl-Wallet auf dem DEVNET mit Spielgeld auf (simuliert eingehende Gebühren).
//   npm run devnet:fund            (1 SOL)
//   npm run devnet:fund -- 0.5
import { Connection, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { GENESIS, loadConfig } from '../src/config.js';

const cfg = loadConfig({ needKeypair: false });
const connection = new Connection(cfg.rpcUrl, 'confirmed');
if (GENESIS[await connection.getGenesisHash()] !== 'devnet') {
  console.error('Nur auf dem Devnet möglich.');
  process.exit(1);
}
const sol = Number(process.argv[2] ?? 1);
try {
  const sig = await connection.requestAirdrop(cfg.rewardWallet, Math.round(sol * LAMPORTS_PER_SOL));
  const bh = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...bh }, 'confirmed');
  console.log(`${sol} Devnet-SOL angekommen.`);
} catch (err) {
  console.error(`Faucet-Fehler: ${String(err.message).split('\n')[0]}`);
  console.error(`Alternativ im Browser: https://faucet.solana.com → ${cfg.rewardWallet.toBase58()}`);
  process.exit(1);
}
console.log(`Kontostand: ${(await connection.getBalance(cfg.rewardWallet)) / LAMPORTS_PER_SOL} SOL`);
