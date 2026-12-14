// Führt sofort eine komplette Runde aus: Snapshots -> Zuteilung -> Auszahlung.
//   npm run round            (zahlt aus)
//   npm run round:dry        (zeigt nur, was passieren würde)
// Optionen: --snapshots 3  --gap 5   (Anzahl Snapshots, Sekunden dazwischen)
import { loadConfig } from '../src/config.js';
import { createEngine } from '../src/engine.js';
import { acquireLock } from '../src/store.js';
import { formatSol, log, sleep } from '../src/util.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback;
};

const cfg = loadConfig();
if (args.includes('--dry-run')) cfg.dryRun = true;
cfg.snapshotsPerRound = opt('--snapshots', cfg.snapshotsPerRound);
if (!cfg.dryRun) acquireLock(cfg.dataDir);

const engine = await createEngine(cfg);
if (engine.state.pendingBatches.length) await engine.resolvePending();
if (engine.state.round?.snapshots.length) {
  log(`Hinweis: Die laufende Runde ${engine.state.round.id} wird durch diese Sofort-Runde ersetzt.`);
}

const count = cfg.snapshotsPerRound;
const gap = opt('--gap', 3);
engine.startRound();
for (let i = 0; i < count; i++) {
  await engine.snapshot();
  if (i < count - 1) await sleep(gap * 1000);
}
const result = await engine.finishRound();

const s = engine.state;
log(
  cfg.dryRun
    ? `Testlauf fertig: ${formatSol(result.allocated)} SOL wären an ${result.shares.size} Holder gegangen.`
    : `Fertig: ${formatSol(result.allocated)} SOL zugeteilt. Insgesamt ausgezahlt: ${formatSol(s.totals.distributedLamports)} SOL in ${s.totals.payoutTxs} Transaktion(en).`,
);
process.exit(0);
