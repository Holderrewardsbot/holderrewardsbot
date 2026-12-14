// Demo: Webseite mit SIMULIERTEN Daten ansehen, ganz ohne Blockchain und ohne SOL.
// Der echte Bot-Code läuft, nur das Solana-Netz ist nachgebaut.
//   npm run demo   → http://localhost:3000
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Keypair, PublicKey, SystemInstruction, SystemProgram, Transaction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { RewardEngine } from '../src/engine.js';
import { startServer } from '../src/server.js';
import { log } from '../src/util.js';

const SOL = 1_000_000_000;
const payer = Keypair.generate();
const DEMO_WALLET = Keypair.generate().publicKey.toBase58();
const POOL = PublicKey.findProgramAddressSync([Buffer.from('demo-pool')], SystemProgram.programId)[0].toBase58();

// 40 simulierte Holder mit unterschiedlich großen Beständen
const holders = { [DEMO_WALLET]: 12_500_000, [POOL]: 380_000_000 };
for (let i = 0; i < 40; i++) {
  holders[Keypair.generate().publicKey.toBase58()] = Math.round(30_000_000 / (i + 1.5) ** 1.2) + 5_000;
}
const raw = (tokens) => BigInt(tokens) * 1_000_000n;

let balance = 0;
const connection = {
  async getProgramAccounts() {
    return Object.entries(holders).map(([owner, tokens]) => {
      const data = Buffer.alloc(40);
      new PublicKey(owner).toBuffer().copy(data, 0);
      data.writeBigUInt64LE(raw(tokens), 32);
      return { pubkey: Keypair.generate().publicKey, account: { data } };
    });
  },
  async getBalance() {
    return balance;
  },
  async getMultipleAccountsInfo(keys) {
    return keys.map((_, i) => (i % 7 === 6 ? null : { lamports: 5_000_000 }));
  },
  async getMinimumBalanceForRentExemption() {
    return 329_600;
  },
  async getLatestBlockhash() {
    return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1_000 };
  },
  async sendRawTransaction(bytes) {
    const tx = Transaction.from(bytes);
    for (const ix of tx.instructions) {
      if (ix.programId.equals(SystemProgram.programId)) balance -= Number(SystemInstruction.decodeTransfer(ix).lamports);
    }
    balance -= 5_000;
    return 'ok';
  },
  async confirmTransaction() {
    return { value: { err: null } };
  },
  async getSignatureStatuses(s) {
    return { value: s.map(() => null) };
  },
  async getBlockHeight() {
    return 900;
  },
};

const cfg = {
  cluster: 'demo',
  mint: Keypair.generate().publicKey,
  tokenName: 'Demo Token',
  tokenSymbol: 'DEMO',
  rewardKeypair: payer,
  rewardWallet: payer.publicKey,
  roundMinutes: 60,
  snapshotsPerRound: 4,
  weightMode: 'min',
  distributePercent: 50,
  reserveLamports: 50_000_000n,
  minTokenBalance: '10000',
  minPayoutLamports: 100_000n,
  exclude: new Set([payer.publicKey.toBase58()]),
  excludeOffCurve: true,
  transfersPerTx: 18,
  priorityFeeMicroLamports: 0,
  dryRun: false,
  port: Number(process.env.PORT || 3000),
  dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'holder-rewards-demo-')),
};

const engine = new RewardEngine(cfg, connection, { programId: TOKEN_PROGRAM_ID, decimals: 6 });
const quiet = console.log;
console.log = () => {}; // Bot-Ausgaben der Simulation ausblenden

// Fünf vergangene Runden mit unterschiedlich viel Gebühreneinnahmen simulieren
const incomes = [0.42, 1.35, 0.8, 2.1, 0.65];
for (const income of incomes) {
  balance += Math.round(income * SOL);
  engine.startRound();
  for (let i = 0; i < cfg.snapshotsPerRound; i++) await engine.snapshot();
  await engine.finishRound();
}
// Zeiten in die Vergangenheit legen, damit der Verlauf realistisch aussieht
const now = Date.now();
engine.state.rounds.forEach((r, i) => {
  r.endedAt = now - (i + 1) * 60 * 60_000 + 20 * 60_000;
});
for (const w of Object.values(engine.state.wallets)) {
  for (const p of w.payouts) p.ts = engine.state.rounds.find((r) => r.id === p.roundId)?.endedAt ?? p.ts;
}
// Laufende Runde: endet in 40 Minuten, neue Gebühren sind schon eingegangen
balance += Math.round(0.9 * SOL);
engine.startRound(now - 20 * 60_000);
await engine.snapshot();
console.log = quiet;

startServer({ cfg, connection, getState: () => engine.state, decimals: 6 });
log('DEMO mit simulierten Daten (kein echtes Netz).');
log(`Zum Ausprobieren im Wallet-Feld: ${DEMO_WALLET}`);
