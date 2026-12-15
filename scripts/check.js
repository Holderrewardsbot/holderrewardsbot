// Prüft alles, bevor der Bot losläuft. Sendet nichts.
//   npm run check   (oder im Menü Punkt 2)
import fs from 'node:fs';
import path from 'node:path';
import { Connection } from '@solana/web3.js';
import { assertNetwork, loadConfig } from '../src/config.js';
import { loadMintInfo, takeSnapshot } from '../src/snapshot.js';
import { computePot, computeWeights } from '../src/rewards.js';
import { planCreatorFeeClaim } from '../src/creator-fees.js';
import { loadState, statePath } from '../src/store.js';
import { decimalToRaw, formatSol, sumBig } from '../src/util.js';
import { c, fail, ok, shortRpc, warn } from './lib/cli.js';

let problems = 0;
const bad = (msg) => {
  problems++;
  fail(msg);
};

console.log(c.bold('\n=== Holder Rewards · Prüfung ===\n'));
let cfg;
try {
  cfg = loadConfig();
  ok('Einstellungen gelesen (.env)');
} catch (err) {
  bad(`Einstellungen: ${err.message}`);
  console.log('\n→ Bitte zuerst die Einrichtung ausführen (Menü 1 bzw. npm run setup).');
  process.exit(1);
}

const connection = new Connection(cfg.rpcUrl, 'confirmed');
try {
  await assertNetwork(connection, cfg);
  ok(`Netz: ${cfg.cluster === 'mainnet-beta' ? c.yellow('MAINNET (echtes Geld)') : cfg.cluster} über ${shortRpc(cfg.rpcUrl)}`);
  if (cfg.cluster === 'mainnet-beta' && /api\.mainnet-beta\.solana\.com/.test(cfg.rpcUrl)) {
    warn('Öffentlicher RPC: für den Dauerbetrieb einen eigenen eintragen (z. B. Helius, kostenlos).');
  }
} catch (err) {
  bad(`Netz: ${err.message}`);
  process.exit(1);
}

let mintInfo;
let snap;
try {
  mintInfo = await loadMintInfo(connection, cfg.mint);
  snap = await takeSnapshot(connection, cfg.mint, mintInfo.programId, { exclude: cfg.exclude, excludeOffCurve: cfg.excludeOffCurve });
  ok(`Token: ${cfg.tokenName} ($${cfg.tokenSymbol}) · ${snap.holders} Holder · ${Object.keys(snap.excluded).length} ausgeschlossen`);
  const minRaw = decimalToRaw(cfg.minTokenBalance, mintInfo.decimals);
  const eligible = computeWeights([snap], cfg.weightMode, minRaw).size;
  console.log(c.dim(`  davon ${eligible} mit mindestens ${cfg.minTokenBalance} Tokens (bekommen Belohnungen)`));
} catch (err) {
  bad(`Token: ${String(err.message).split('\n')[0]}`);
}

let state = null;
try {
  state = loadState(statePath(cfg.dataDir), cfg.mint.toBase58(), cfg.cluster);
} catch (err) {
  bad(`Gespeicherter Zustand: ${err.message}`);
}

try {
  const balance = BigInt(await connection.getBalance(cfg.rewardWallet, 'confirmed'));
  const owed = state ? sumBig(Object.values(state.wallets).map((w) => w.owed)) : 0n;
  const { pot } = computePot({ balance, reserve: cfg.reserveLamports, owedTotal: owed, percent: cfg.distributePercent });
  const msg = `Auszahl-Wallet ${cfg.rewardWallet.toBase58()} · Guthaben ${formatSol(balance)} SOL`;
  if (balance === 0n) warn(`${msg} → noch leer. SOL hinschicken, das ist der Belohnungstopf.`);
  else if (balance <= cfg.reserveLamports + owed) warn(`${msg} → reicht nur für Reserve/Angespartes, nächste Runde verteilt nichts.`);
  else ok(`${msg} → nächste Runde verteilt ca. ${formatSol(pot)} SOL`);
  if (owed > 0n) console.log(c.dim(`  ${formatSol(owed)} SOL sind Holdern schon zugeteilt (angespart) und bleiben reserviert.`));
} catch (err) {
  bad(`Auszahl-Wallet: ${err.message}`);
}

if (cfg.claimCreatorFees) {
  try {
    const creator = cfg.creatorKeypair?.publicKey ?? cfg.rewardWallet;
    const plan = await planCreatorFeeClaim(connection, { mint: cfg.mint, creator, rewardWallet: cfg.rewardWallet });
    if (!plan.skip) {
      const ready = plan.bondingCurve + plan.pumpSwap;
      ok(`Creator-Fees: werden jede Runde automatisch abgeholt (Creator ${creator.toBase58()}) · gerade abholbar ${formatSol(ready)} SOL`);
    } else if (cfg.creatorKeypair) bad(`Creator-Fees: ${plan.skip}`);
    else if (plan.curve?.isHolderReward) warn(`Creator-Fees: ${plan.skip}`);
    else console.log(c.dim('  Creator-Fees: nicht automatisch (kein Creator-Schlüssel). Selbst abholen und an die Auszahl-Wallet senden.'));
  } catch (err) {
    bad(`Creator-Fees: ${String(err.message).split('\n')[0]}`);
  }
}

const lock = path.join(cfg.dataDir, 'bot.lock');
if (fs.existsSync(lock)) {
  const pid = Number(fs.readFileSync(lock, 'utf8'));
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch (err) {
    alive = err.code === 'EPERM';
  }
  if (alive) ok(`Bot läuft gerade (Prozess ${pid}).`);
  else console.log(c.dim('  Bot läuft gerade nicht.'));
} else {
  console.log(c.dim('  Bot läuft gerade nicht.'));
}

if (state?.rounds?.length) {
  const r = state.rounds[0];
  console.log(c.dim(`  Letzte Runde #${r.id}: ${formatSol(r.paidLamports)} SOL an ${r.paidWallets} Wallets, ${new Date(r.endedAt).toLocaleString('de-DE')}`));
  console.log(c.dim(`  Insgesamt ausgezahlt: ${formatSol(state.totals.distributedLamports)} SOL`));
}
if (state?.pendingBatches?.length) warn(`${state.pendingBatches.length} Transaktion(en) noch unbestätigt; der Bot prüft sie beim Start.`);

console.log('');
if (cfg.dryRun) warn(`Modus: ${c.bold('TESTMODUS')}. Es wird nichts gesendet. Live schalten: Menü 5.`);
else ok(`Modus: ${c.bold(c.green('LIVE'))}. Der Bot zahlt echte ${cfg.cluster === 'mainnet-beta' ? 'SOL' : 'Devnet-SOL'} aus.`);

console.log(problems ? c.red(`\n${problems} Problem(e) gefunden.`) : c.green('\nAlles bereit.'));
process.exit(problems ? 1 : 0);
