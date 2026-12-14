// Startet Bot und Webseite zusammen: npm start
import { Connection } from '@solana/web3.js';
import { loadConfig } from './config.js';
import { createEngine } from './engine.js';
import { startServer } from './server.js';
import { acquireLock } from './store.js';
import { log } from './util.js';

const cfg = loadConfig({ allowPrelaunch: true });

// Gratis-Hoster (z. B. Render) legen die App nach 15 Min ohne Besucher schlafen, dann stünde der Bot still.
// Ein Aufruf der eigenen öffentlichen Adresse alle 10 Min hält sie wach. Render setzt RENDER_EXTERNAL_URL selbst.
function keepAwake() {
  const keepAliveUrl = process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL;
  if (!keepAliveUrl) return;
  const ping = () =>
    fetch(new URL('/api/health', keepAliveUrl), { signal: AbortSignal.timeout(20_000) }).catch((err) =>
      log('Wach-Ping fehlgeschlagen:', err.message),
    );
  setInterval(ping, 10 * 60_000).unref();
  log(`Wach-Ping alle 10 Min an ${keepAliveUrl}`);
}

if (cfg.prelaunch) {
  // Vorstart: Den Token gibt es noch nicht. Die Webseite ist schon erreichbar, der Bot wartet.
  log('Vorstart-Modus: TOKEN_MINT ist noch leer. Nur die Webseite läuft; der Bot startet, sobald TOKEN_MINT gesetzt ist.');
  startServer({ cfg, connection: new Connection(cfg.rpcUrl, 'confirmed'), getState: () => null, decimals: 0 });
  keepAwake();
} else {
  await runBot();
}

async function runBot() {
  if (!cfg.dryRun) acquireLock(cfg.dataDir);
  const engine = await createEngine(cfg, { restore: false });

  if (cfg.runServer) {
    startServer({ cfg, connection: engine.connection, getState: () => engine.state, decimals: engine.mintInfo.decimals });
    keepAwake();
  }

  // Leerer Zustand (Neustart beim Gratis-Hoster): Verlauf aus der Blockchain holen, während die Webseite schon läuft.
  await engine.restoreFromChainIfEmpty();

  // Strg+C: laufenden Schritt (z. B. eine Auszahlung) sauber zu Ende bringen, dann beenden.
  let stopping = false;
  let wake = null;
  const nap = (ms) =>
    new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(t);
        resolve();
      };
    });
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      if (stopping) process.exit(1);
      stopping = true;
      log('Beende nach dem aktuellen Schritt … (nochmal Strg+C erzwingt)');
      wake?.();
    });
  }

  log(
    `Bot läuft: Runden à ${cfg.roundMinutes} Min, ${cfg.snapshotsPerRound} Snapshots je Runde, ` +
      `Gewichtung "${cfg.weightMode}", ${cfg.distributePercent} % des Topfs pro Runde`,
  );

  while (!stopping) {
    let wait;
    try {
      wait = await engine.tick();
    } catch (err) {
      log('Fehler:', err?.message ?? err, '→ neuer Versuch in 30 s');
      wait = 30_000;
    }
    if (!stopping) await nap(wait);
  }
  log('Beendet.');
  process.exit(0);
}
