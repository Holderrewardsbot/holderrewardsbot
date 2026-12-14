// Speichert den Zustand des Bots als JSON-Datei (data/state.json).
// Alle Beträge sind Strings, weil JSON keine BigInts kennt.
import fs from 'node:fs';
import path from 'node:path';

export function emptyState(mint, cluster) {
  return {
    version: 1,
    mint,
    cluster,
    round: null, // { id, startedAt, endsAt, plannedSnapshots: [ts], nextSnapshotIdx, snapshots: [{ts, balances}] }
    wallets: {}, // owner -> { owed, paid, lastWeight, payouts: [{sig, lamports, ts}] }
    totals: { distributedLamports: '0', rounds: 0, payoutTxs: 0 },
    rounds: [], // letzte Runden, neueste zuerst
    pendingBatches: [], // gesendete, noch nicht bestätigte Transaktionen
    lastSnapshot: null, // { ts, holders, totalBalance }
  };
}

export function statePath(dataDir) {
  return path.join(dataDir, 'state.json');
}

export function loadState(file, mint, cluster) {
  if (!fs.existsSync(file)) return emptyState(mint, cluster);
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (state.mint !== mint || state.cluster !== cluster) {
    throw new Error(
      `${file} gehört zu Token ${state.mint} auf ${state.cluster}. ` +
        `Für einen anderen Token oder ein anderes Netz einen eigenen DATA_DIR verwenden.`,
    );
  }
  return state;
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  // Unter Windows kann rename kurz scheitern, wenn der Webserver gerade liest.
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      if (i >= 20) throw err;
      const until = Date.now() + 25;
      while (Date.now() < until) {} // kurz warten (synchron, bewusst)
    }
  }
}

/** Verhindert, dass zwei Bot-Prozesse gleichzeitig auszahlen (Doppelzahlungen). */
export function acquireLock(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'bot.lock');
  if (fs.existsSync(file)) {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid && isAlive(pid)) {
      throw new Error(`Der Bot läuft schon (PID ${pid}). Erst beenden, dann neu starten.`);
    }
  }
  fs.writeFileSync(file, String(process.pid));
  const release = () => {
    try {
      if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file);
    } catch {}
  };
  process.on('exit', release);
  return release;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** Liest den Zustand für den Webserver; Ergebnis wird kurz zwischengespeichert. */
export function cachedReader(file, ttlMs = 3000) {
  let cache = null;
  let at = 0;
  return () => {
    if (cache && Date.now() - at < ttlMs) return cache;
    try {
      cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
      at = Date.now();
    } catch {
      // Datei wird gerade geschrieben: alten Stand behalten.
    }
    return cache;
  };
}
