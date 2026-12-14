// Webserver: liefert die Webseite (public/) und eine kleine, nur lesende API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Connection, PublicKey } from '@solana/web3.js';
import { loadConfig } from './config.js';
import { loadMintInfo } from './snapshot.js';
import { downloadLogo } from './metadata.js';
import { cachedReader, statePath } from './store.js';
import { formatSol, log, sumBig } from './util.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};

/**
 * @param {object} o
 * @param {object} o.cfg
 * @param {Connection} o.connection
 * @param {() => object|null} o.getState
 * @param {number} o.decimals
 */
export function startServer({ cfg, connection, getState, decimals }) {
  // Logo einmal herunterladen und selbst ausliefern (Besucher hängen nicht von IPFS ab).
  let logo = null;
  let logoTriedAt = 0;
  const logoCache = path.join(cfg.dataDir, 'logo-cache.json');
  try {
    const c = JSON.parse(fs.readFileSync(logoCache, 'utf8'));
    if (c.url === cfg.tokenImage) logo = { type: c.type, body: Buffer.from(c.body, 'base64') };
  } catch {}
  function refreshLogo() {
    if (logo || !cfg.tokenImage || Date.now() - logoTriedAt < 10 * 60_000) return;
    logoTriedAt = Date.now();
    downloadLogo(cfg.tokenImage)
      .then((l) => {
        logo = l;
        try {
          fs.mkdirSync(cfg.dataDir, { recursive: true });
          fs.writeFileSync(logoCache, JSON.stringify({ url: cfg.tokenImage, type: l.type, body: l.body.toString('base64') }));
        } catch {}
      })
      .catch((err) => log('Logo nicht ladbar:', err.message));
  }
  refreshLogo();

  let balanceCache = { at: 0, value: null };
  async function walletBalance() {
    if (!cfg.rewardWallet) return 0n; // Vorstart ohne Auszahl-Wallet
    if (Date.now() - balanceCache.at < 15_000 && balanceCache.value !== null) return balanceCache.value;
    try {
      const v = BigInt(await connection.getBalance(cfg.rewardWallet, 'confirmed'));
      balanceCache = { at: Date.now(), value: v };
    } catch (err) {
      log('Kontostand nicht abrufbar:', err.message);
    }
    return balanceCache.value ?? 0n;
  }

  // Mindestbetrag für leere Wallets (Solana "rent exemption"), ändert sich selten.
  let rentCache = { at: 0, value: null };
  async function rentExemptMin() {
    if (rentCache.value !== null && Date.now() - rentCache.at < 3_600_000) return rentCache.value;
    try {
      rentCache = { at: Date.now(), value: BigInt(await connection.getMinimumBalanceForRentExemption(0)) };
    } catch {}
    return rentCache.value ?? 0n;
  }

  async function stats() {
    const state = getState();
    const balance = await walletBalance();
    const owed = state ? sumBig(Object.values(state.wallets).map((w) => w.owed)) : 0n;
    const pot = balance - cfg.reserveLamports - owed;
    refreshLogo();
    return {
      prelaunch: Boolean(cfg.prelaunch),
      token: {
        name: cfg.tokenName,
        symbol: cfg.tokenSymbol,
        mint: cfg.mint ? cfg.mint.toBase58() : null,
        decimals,
        logo: logo ? '/logo' : null,
      },
      links: cfg.links ?? {},
      cluster: cfg.cluster,
      rewardWallet: cfg.rewardWallet ? cfg.rewardWallet.toBase58() : null,
      rules: {
        roundMinutes: cfg.roundMinutes,
        snapshotsPerRound: cfg.snapshotsPerRound,
        weightMode: cfg.weightMode,
        distributePercent: cfg.distributePercent,
        minTokenBalance: cfg.minTokenBalance,
        minPayoutSol: formatSol(cfg.minPayoutLamports, 9),
        reserveSol: formatSol(cfg.reserveLamports, 9),
        emptyWalletMinSol: formatSol(await rentExemptMin(), 9),
      },
      wallet: {
        balanceLamports: balance.toString(),
        owedLamports: owed.toString(),
        potLamports: (pot > 0n ? pot : 0n).toString(),
      },
      totals: {
        distributedLamports: state?.totals.distributedLamports ?? '0',
        rounds: state?.totals.rounds ?? 0,
        payoutTxs: state?.totals.payoutTxs ?? 0,
        walletsPaid: state ? Object.values(state.wallets).filter((w) => BigInt(w.paid) > 0n).length : 0,
      },
      // Snapshot-Zeitpunkte bleiben geheim, nur das Rundenende ist öffentlich.
      round: state?.round ? { id: state.round.id, startedAt: state.round.startedAt, endsAt: state.round.endsAt } : null,
      holders: state?.lastSnapshot?.holders ?? null,
      excluded: (state?.lastSnapshot?.excluded ?? []).map(({ owner, reason, amount }) => ({ owner, reason, amount })),
      rounds: (state?.rounds ?? []).slice(0, 12).map((r) => ({
        id: r.id,
        endedAt: r.endedAt,
        potLamports: r.potLamports,
        holders: r.holders,
        paidLamports: r.paidLamports,
        paidWallets: r.paidWallets,
        txs: r.txs,
      })),
      updatedAt: Date.now(),
    };
  }

  async function walletInfo(address) {
    const state = getState();
    const w = state?.wallets[address];
    const latest = state?.round?.snapshots?.at(-1)?.balances?.[address];
    const counted = BigInt(latest ?? w?.lastWeight ?? '0');
    const totalBalance = BigInt(state?.lastSnapshot?.totalBalance ?? '0');
    const excluded =
      cfg.exclude.has(address) || (state?.lastSnapshot?.excluded ?? []).some((e) => e.owner === address);

    let estimatedNext = 0n;
    if (counted > 0n && totalBalance > 0n) {
      const balance = await walletBalance();
      const owed = sumBig(Object.values(state.wallets).map((x) => x.owed));
      const pot = balance - cfg.reserveLamports - owed;
      if (pot > 0n) {
        estimatedNext = (pot * BigInt(Math.round(cfg.distributePercent * 100)) * counted) / (10000n * totalBalance);
      }
    }

    return {
      address,
      known: Boolean(w) || counted > 0n,
      excluded,
      countedBalance: counted.toString(),
      sharePercent: totalBalance > 0n ? Number((counted * 1_000_000n) / totalBalance) / 10_000 : 0,
      owedLamports: w?.owed ?? '0',
      paidLamports: w?.paid ?? '0',
      estimatedNextLamports: estimatedNext.toString(),
      payouts: w?.payouts ?? [],
    };
  }

  function send(res, status, body, headers = {}) {
    res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
    res.end(body);
  }
  const json = (res, status, obj) =>
    send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });

  function serveStatic(res, urlPath) {
    const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
    const file = path.resolve(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    }
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    const cache = rel.startsWith('fonts/') ? 'public, max-age=2592000' : 'no-cache';
    send(res, 200, fs.readFileSync(file), { 'Content-Type': type, 'Cache-Control': cache });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/stats') return json(res, 200, await stats());
      if (url.pathname === '/api/health') return json(res, 200, { ok: true });
      if (url.pathname === '/logo') {
        if (!logo) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
        return send(res, 200, logo.body, { 'Content-Type': logo.type, 'Cache-Control': 'public, max-age=3600' });
      }
      const m = url.pathname.match(/^\/api\/wallet\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
      if (m) {
        if (cfg.prelaunch) return json(res, 503, { error: 'not_live' });
        try {
          new PublicKey(m[1]);
        } catch {
          return json(res, 400, { error: 'invalid_address' });
        }
        return json(res, 200, await walletInfo(m[1]));
      }
      if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'not_found' });
      return serveStatic(res, url.pathname);
    } catch (err) {
      log('Serverfehler:', err.message);
      return json(res, 500, { error: 'server_error' });
    }
  });

  server.listen(cfg.port, () => log(`Webseite läuft auf http://localhost:${cfg.port}`));
  return server;
}

// Direkt gestartet (npm run server): nur Webseite, ohne Bot. Braucht keinen privaten Schlüssel.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig({ needKeypair: false, allowPrelaunch: true });
  const connection = new Connection(cfg.rpcUrl, 'confirmed');
  const { decimals } = cfg.prelaunch ? { decimals: 0 } : await loadMintInfo(connection, cfg.mint);
  startServer({ cfg, connection, getState: cachedReader(statePath(cfg.dataDir)), decimals });
}
