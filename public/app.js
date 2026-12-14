'use strict';

// ---------- Texts ----------
const TEXT = {
  brandDefault: 'Holder Rewards',
  buy: 'Buy {sym}',
  website: 'Website',
  h1Pre: 'Trading fees go to every holder, in SOL',
  h1Paid: '{x} SOL paid out to holders',
  h1First: 'The first round is running',
  leadLive: '{EveryCap}, {percent}% of the reward pot goes to all {sym} holders, in proportion to their balance. Every payout can be checked on-chain.',
  leadPre: '{tokenRef} launches soon. From launch, {percent}% of the reward pot goes to all holders {every}, in proportion to their balance, straight to their wallets.',
  theToken: 'The token',
  dialNext: 'Next payout',
  dialSub: 'Round {id} · {pot} in the pot',
  dialRunning: 'Paying out',
  dialPreLabel: 'Status',
  dialPreValue: 'Before launch',
  dialPreSub: 'Round one starts with the token',
  netMain: 'Solana mainnet',
  netDevnet: 'Devnet · test money',
  netTestnet: 'Testnet · test money',
  netLocalnet: 'Local test network',
  netDemo: 'Demo · simulated data',
  netPre: 'Launch in preparation',
  fDist: 'Distributed so far',
  fDistSub: '{rounds} rounds · {tx} transactions',
  fPot: 'In the pot',
  fPotSub: '{x} SOL in the reward wallet',
  fHolders: 'Holders',
  fHoldersSub: '{n} wallets paid so far',
  fPct: 'Share of the pot per round',
  fPctSub: 'goes to holders',
  fEvery: 'Round length',
  fEverySub: 'then it pays out',
  fSnap: 'Snapshots per round',
  fSnapSub: 'at random moments',
  roundsEmpty: 'No payouts yet. The first round is running.',
  roundsPre: 'From the first round on, every payout appears here with a link to its transaction.',
  roundMeta: '{time} · {n} wallets',
  wNoPayouts: 'No payouts yet.',
  wNoteUnknown: 'This wallet holds no counted tokens right now.',
  wNoteExcluded: 'This address is excluded from rewards (pool, curve or project wallet).',
  wNoteOwed: 'Small amounts are saved up and sent once they reach the minimum payout.',
  roundShort: 'Round {id}',
  step2Text: '{k}× per round, at random moments, the bot records every holder’s balance. {mode}',
  modeMin: 'Your lowest balance across those snapshots counts, so buying right before a snapshot does not help.',
  modeAvg: 'Your average balance across those snapshots counts.',
  step3Text: 'At the end of each round, {percent}% of the pot is split by share and sent straight to your wallet. Nothing to claim.',
  ruleMin: 'Minimum balance to qualify: **{x}**',
  rulePayout: 'Amounts below **{x} SOL** are saved up and paid out later.',
  ruleEmpty: 'Wallets with 0 SOL first need at least **{x} SOL** in rewards (a Solana network rule).',
  ruleExcluded: 'Pools, the bonding curve and project wallets are **excluded**.',
  ruleReserve: '**{x} SOL** stays in the reward wallet to pay network fees.',
  trPending: 'Published at launch',
  trNoneExcluded: 'None in the latest snapshot.',
  reasonListe: 'Project wallet',
  reasonProgramm_konto: 'Pool / curve',
  copy: 'Copy',
  copied: 'Copied',
  updated: 'Live data from the Solana blockchain · updated {time}',
  updatedPre: 'Updated {time}',
  invalidAddress: 'That is not a valid Solana address.',
  loadError: 'Could not load data. Retrying…',
  every: 'every {n} minutes', every1: 'every minute',
  everyH: 'every {n} hours', everyH1: 'every hour',
  everyD: 'every {n} days', everyD1: 'every day',
  shortMin: '{n} min', shortH: '{n} h', shortD: '{n} d',
};

let stats = null;
let lastWallet = null;

const $ = (id) => document.getElementById(id);
const t = (key, vars = {}) => (TEXT[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

// ---------- Formatting ----------
const LOCALE = 'en-US';
const nf = (opts) => new Intl.NumberFormat(LOCALE, opts);
const solNumber = (lamports) => Number(BigInt(lamports || '0')) / 1e9;
function solDigits(n) {
  return n === 0 ? 0 : n >= 100 ? 2 : n >= 1 ? 3 : n >= 0.01 ? 4 : 6;
}
function fmtSolNum(lamports) {
  const n = solNumber(lamports);
  const d = solDigits(n);
  return nf({ minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d }).format(n);
}
const fmtSol = (lamports) => `${fmtSolNum(lamports)} SOL`;
function fmtToken(raw, decimals) {
  const n = Number(BigInt(raw || '0')) / 10 ** decimals;
  return nf({ maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n);
}
const fmtInt = (n) => nf().format(n);
const fmtTime = (ts) => new Date(ts).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function every(minutes) {
  const [k, n] = minutes % 1440 === 0 ? ['everyD', minutes / 1440] : minutes % 60 === 0 ? ['everyH', minutes / 60] : ['every', minutes];
  return n === 1 ? t(`${k}1`) : t(k, { n: fmtInt(n) });
}
function everyShort(minutes) {
  if (minutes % 1440 === 0) return t('shortD', { n: fmtInt(minutes / 1440) });
  if (minutes % 60 === 0) return t('shortH', { n: fmtInt(minutes / 60) });
  return t('shortMin', { n: fmtInt(minutes) });
}

function explorer(kind, id) {
  const c = stats?.cluster;
  const q = c && c !== 'mainnet-beta' ? `?cluster=${c === 'localnet' ? 'custom' : c}` : '';
  return `https://solscan.io/${kind}/${id}${q}`;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

/** "Text **bold** text" to DOM nodes, safely (no innerHTML). */
function richText(str) {
  const frag = document.createDocumentFragment();
  str.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (part.startsWith('**') && part.endsWith('**')) frag.append(el('strong', {}, part.slice(2, -2)));
    else if (part) frag.append(part);
  });
  return frag;
}

const ext = { target: '_blank', rel: 'noopener noreferrer' };
const txLink = (sig) => el('a', { href: explorer('tx', sig), ...ext }, short(sig));

/** Large figure with a small unit after it. */
function setFigure(n, label, value, unit, sub) {
  $(`f${n}-label`).textContent = label;
  $(`f${n}-value`).replaceChildren(value, ...(unit ? [el('span', { class: 'unit' }, unit)] : []));
  $(`f${n}-sub`).textContent = sub;
}

// ---------- Round dial ----------
const RING = 2 * Math.PI * 150;

function drawTicks() {
  const lines = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * 2 * Math.PI;
    const p = (r) => [(200 + r * Math.sin(a)).toFixed(1), (200 - r * Math.cos(a)).toFixed(1)];
    const [x1, y1] = p(i % 5 ? 174 : 168);
    const [x2, y2] = p(184);
    return `<line class="${i % 5 ? 't' : 't5'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  });
  $('ticks').innerHTML = lines.join('');
}

function setProgress(frac) {
  $('ring').style.strokeDashoffset = String(RING * (1 - frac));
  const a = frac * 2 * Math.PI - Math.PI / 2;
  $('ring-head').setAttribute('cx', (200 + 150 * Math.cos(a)).toFixed(1));
  $('ring-head').setAttribute('cy', (200 + 150 * Math.sin(a)).toFixed(1));
}

function tick() {
  if (!stats || stats.prelaunch || !stats.round) return;
  const { startedAt, endsAt } = stats.round;
  const now = Date.now();
  setProgress(Math.min(1, Math.max(0, (now - startedAt) / Math.max(1, endsAt - startedAt))));
  const value = $('dial-value');
  const ms = endsAt - now;
  if (ms <= 0) {
    value.textContent = t('dialRunning');
    value.classList.add('is-text');
    return;
  }
  const s = Math.floor(ms / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  value.textContent = h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
  value.classList.remove('is-text');
}

// ---------- Rendering ----------
function renderHeader(pre, token, sym) {
  const name = token.name || t('brandDefault');
  document.title = sym ? `${name} (${sym})` : name;
  $('brand-name').textContent = name;
  $('brand-sym').textContent = sym;
  if (token.logo && !$('mark').querySelector('img')) $('mark').replaceChildren(el('img', { src: token.logo, alt: '' }));

  const net = $('net');
  net.hidden = false;
  net.classList.toggle('is-main', !pre && stats.cluster === 'mainnet-beta');
  net.textContent = pre
    ? t('netPre')
    : ({ 'mainnet-beta': t('netMain'), devnet: t('netDevnet'), testnet: t('netTestnet'), demo: t('netDemo') }[stats.cluster] ?? t('netLocalnet'));
}

function renderHero(pre, sym, rules) {
  const distributed = BigInt(stats.totals.distributedLamports);
  $('headline').textContent = pre
    ? t('h1Pre')
    : distributed > 0n
      ? t('h1Paid', { x: fmtSolNum(stats.totals.distributedLamports) })
      : t('h1First');

  const ev = every(rules.roundMinutes);
  $('lead').textContent = pre
    ? t('leadPre', { tokenRef: sym || t('theToken'), every: ev, percent: fmtInt(rules.distributePercent) })
    : t('leadLive', { EveryCap: cap(ev), sym, percent: fmtInt(rules.distributePercent) });

  const L = stats.links || {};
  const items = [];
  if (L.buy && sym) items.push(el('a', { class: 'btn', href: L.buy, ...ext }, t('buy', { sym })));
  for (const [key, label] of [['x', 'X'], ['telegram', 'Telegram'], ['website', t('website')]]) {
    if (L[key]) items.push(el('a', { class: 'line-btn', href: L[key], ...ext }, label));
  }
  $('actions').replaceChildren(...items);
  $('actions').hidden = items.length === 0;

  $('dial').classList.toggle('pre', pre || !stats.round);
  if (pre) {
    $('dial-label').textContent = t('dialPreLabel');
    $('dial-value').textContent = t('dialPreValue');
    $('dial-value').classList.add('is-text');
    $('dial-sub').textContent = t('dialPreSub');
  } else {
    $('dial-label').textContent = t('dialNext');
    $('dial-sub').textContent = stats.round ? t('dialSub', { id: stats.round.id, pot: fmtSol(stats.wallet.potLamports) }) : '';
    tick();
  }
}

function renderFigures(pre, rules) {
  if (pre) {
    setFigure(1, t('fPct'), fmtInt(rules.distributePercent), '%', t('fPctSub'));
    setFigure(2, t('fEvery'), everyShort(rules.roundMinutes), '', t('fEverySub'));
    setFigure(3, t('fSnap'), `${fmtInt(rules.snapshotsPerRound)}×`, '', t('fSnapSub'));
    return;
  }
  const T = stats.totals;
  setFigure(1, t('fDist'), fmtSolNum(T.distributedLamports), 'SOL', t('fDistSub', { rounds: fmtInt(T.rounds), tx: fmtInt(T.payoutTxs) }));
  setFigure(2, t('fPot'), fmtSolNum(stats.wallet.potLamports), 'SOL', t('fPotSub', { x: fmtSolNum(stats.wallet.balanceLamports) }));
  setFigure(3, t('fHolders'), stats.holders == null ? '–' : fmtInt(stats.holders), '', t('fHoldersSub', { n: fmtInt(T.walletsPaid) }));
}

function renderRounds(pre) {
  const rows = pre ? [] : stats.rounds.filter((r) => BigInt(r.paidLamports) > 0n || BigInt(r.potLamports) > 0n);
  const max = Math.max(0, ...rows.map((r) => solNumber(r.paidLamports)));
  $('bars').replaceChildren(
    ...rows.map((r) => {
      const fill = el('span', { class: 'r-fill' });
      fill.style.width = `${max > 0 ? (solNumber(r.paidLamports) / max) * 100 : 0}%`;
      const txs = r.txs.slice(0, 3).map(txLink);
      const more = r.txs.length > 3 ? ` +${r.txs.length - 3}` : '';
      return el(
        'li',
        {},
        el('span', { class: 'r-id' }, `#${r.id}`),
        el('span', { class: 'r-track' }, fill),
        el('span', { class: 'r-amt' }, fmtSol(r.paidLamports)),
        el('span', { class: 'r-meta' }, `${t('roundMeta', { time: fmtTime(r.endedAt), n: fmtInt(r.paidWallets) })} ·`, ...txs, more),
      );
    }),
  );
  $('bars-empty').hidden = rows.length > 0;
  $('bars-empty').textContent = pre ? t('roundsPre') : t('roundsEmpty');
  $('checker').hidden = pre;
  $('split').classList.toggle('solo', pre);
}

function setAddress(id, value, kind) {
  $(id).textContent = value || t('trPending');
  $(id).classList.toggle('pending', !value);
  $(`${id}-actions`).hidden = !value;
  if (value) $(`${id}-link`).href = explorer(kind, value);
}

function renderHow(pre, rules, sym) {
  $('step2-text').textContent = t('step2Text', {
    k: rules.snapshotsPerRound,
    mode: t(rules.weightMode === 'avg' ? 'modeAvg' : 'modeMin'),
  });
  $('step3-text').textContent = t('step3Text', { percent: fmtInt(rules.distributePercent) });

  const sol = (x) => nf({ maximumFractionDigits: 9 }).format(Number(x));
  const items = [];
  if (Number(rules.minTokenBalance) > 0) items.push(t('ruleMin', { x: `${nf().format(Number(rules.minTokenBalance))} ${sym}`.trim() }));
  items.push(t('rulePayout', { x: sol(rules.minPayoutSol) }));
  if (Number(rules.emptyWalletMinSol) > 0) items.push(t('ruleEmpty', { x: sol(rules.emptyWalletMinSol) }));
  items.push(t('ruleExcluded'));
  items.push(t('ruleReserve', { x: sol(rules.reserveSol) }));
  $('rules').replaceChildren(...items.map((r) => el('li', {}, richText(r))));

  setAddress('tr-reward', stats.rewardWallet, 'account');
  setAddress('tr-mint', stats.token.mint, 'token');

  $('excluded-block').hidden = pre;
  const ex = stats.excluded || [];
  $('tr-excluded').replaceChildren(
    ...(ex.length
      ? ex.map((e) =>
          el(
            'li',
            {},
            el('a', { href: explorer('account', e.owner), ...ext }, short(e.owner)),
            el('span', { class: 'tag' }, t(`reason${cap(e.reason)}`)),
            el('span', { class: 'amount' }, `${fmtToken(e.amount, stats.token.decimals)} ${sym}`),
          ),
        )
      : [el('li', { class: 'none' }, t('trNoneExcluded'))]),
  );
}

function render() {
  if (!stats) return;
  const pre = Boolean(stats.prelaunch);
  const { token, rules } = stats;
  const sym = token.symbol ? `$${token.symbol}` : '';

  renderHeader(pre, token, sym);
  renderHero(pre, sym, rules);
  renderFigures(pre, rules);
  renderRounds(pre);
  renderHow(pre, rules, sym);

  const time = new Date(stats.updatedAt).toLocaleTimeString(LOCALE);
  $('updated').textContent = t(pre ? 'updatedPre' : 'updated', { time });
  if (lastWallet) renderWallet(lastWallet);
}

function renderWallet(w) {
  const dec = stats?.token.decimals ?? 0;
  const sym = stats?.token.symbol ? `$${stats.token.symbol}` : '';
  $('w-counted').textContent = `${fmtToken(w.countedBalance, dec)} ${sym}`.trim();
  $('w-share').textContent = `${nf({ maximumFractionDigits: 4 }).format(w.sharePercent)}%`;
  $('w-next').textContent = BigInt(w.estimatedNextLamports) > 0n ? `≈ ${fmtSol(w.estimatedNextLamports)}` : '–';
  $('w-paid').textContent = fmtSol(w.paidLamports);
  $('w-owed').textContent = fmtSol(w.owedLamports);

  let noteKey = null;
  if (w.excluded) noteKey = 'wNoteExcluded';
  else if (BigInt(w.countedBalance) === 0n) noteKey = 'wNoteUnknown';
  else if (BigInt(w.owedLamports) > 0n) noteKey = 'wNoteOwed';
  $('w-note').hidden = !noteKey;
  if (noteKey) $('w-note').textContent = t(noteKey);

  $('w-payouts').replaceChildren(
    ...(w.payouts.length
      ? w.payouts.map((p) =>
          el(
            'li',
            {},
            el('span', { class: 'muted' }, `${fmtTime(p.ts)} · ${t('roundShort', { id: p.roundId })}`),
            el('span', {}, el('strong', {}, `+${fmtSol(p.lamports)}`), txLink(p.sig)),
          ),
        )
      : [el('li', { class: 'muted' }, t('wNoPayouts'))]),
  );
  $('checker-result').hidden = false;
}

// ---------- Data ----------
async function loadStats() {
  try {
    const res = await fetch('/api/stats', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    stats = await res.json();
    render();
  } catch {
    $('updated').textContent = t('loadError');
  }
}

async function checkWallet(address) {
  const err = $('checker-error');
  err.hidden = true;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    err.textContent = t('invalidAddress');
    err.hidden = false;
    return;
  }
  const btn = $('checker-button');
  btn.disabled = true;
  try {
    const res = await fetch(`/api/wallet/${address}`, { cache: 'no-store' });
    if (res.status === 400) throw new Error('invalid');
    if (!res.ok) throw new Error('load');
    lastWallet = await res.json();
    renderWallet(lastWallet);
    localStorage.setItem('wallet', address);
  } catch (e) {
    err.textContent = t(e.message === 'invalid' ? 'invalidAddress' : 'loadError');
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

// ---------- Start ----------
document.querySelectorAll('[data-copy]').forEach((b) =>
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($(b.dataset.copy).textContent);
      b.textContent = t('copied');
      setTimeout(() => (b.textContent = t('copy')), 1500);
    } catch {}
  }),
);

$('checker-form').addEventListener('submit', (e) => {
  e.preventDefault();
  checkWallet($('checker-input').value.trim());
});

drawTicks();
const saved = localStorage.getItem('wallet');
if (saved) $('checker-input').value = saved;
loadStats().then(() => {
  if (saved && stats && !stats.prelaunch) checkWallet(saved);
});
setInterval(loadStats, 15_000);
setInterval(tick, 1_000);
setInterval(() => lastWallet && stats && !stats.prelaunch && checkWallet(lastWallet.address), 60_000);
