'use strict';

// ---------- Texte (Deutsch / Englisch) ----------
const I18N = {
  en: {
    eyebrow: 'Holder rewards',
    buy: 'Buy {sym}',
    website: 'Website',
    headlineA: 'Hold {sym}.',
    headlineB: 'Earn SOL.',
    lead: 'Every {every}, {percent}% of the reward pot is shared among all holders, in proportion to how much they hold. Every payout is on-chain and verifiable.',
    statDistributed: 'Distributed so far',
    statPot: 'Reward pot now',
    statHolders: 'Holders',
    statNext: 'Next payout in',
    distributedSub: 'Transactions: {tx} · Rounds: {rounds}',
    potSub: '{x} SOL in the reward wallet',
    holdersSub: 'Wallets paid so far: {n}',
    nextSub: 'Round {id}',
    nextRunning: 'Paying out…',
    checkerTitle: 'Check your wallet',
    checkerHint: 'Paste your wallet address. No connecting, no signing: this page only reads.',
    checkerPlaceholder: 'Your Solana wallet address',
    checkerButton: 'Check',
    wCounted: 'Counted balance',
    wShare: 'Share of holders',
    wNext: 'Next payout (estimate)',
    wPaid: 'Received in total',
    wOwed: 'Saved up, not paid yet',
    wPayouts: 'Your latest payouts',
    wNoPayouts: 'No payouts yet.',
    wNoteUnknown: 'This wallet holds no counted tokens right now.',
    wNoteExcluded: 'This address is excluded from rewards (pool, curve or project wallet).',
    wNoteOwed: 'Small amounts are saved up and sent once they reach the minimum payout.',
    roundShort: 'Round {id}',
    howTitle: 'How it works',
    step1Title: 'Fees fill the pot',
    step1Text: 'Trading fees are collected in a public reward wallet. Anyone can watch it on the explorer.',
    step2Title: 'Random snapshots',
    step2Text: '{k}× per round, at random moments, the bot records every holder’s balance. {mode}',
    modeMin: 'Your lowest balance across those snapshots counts, so buying right before a snapshot does not help.',
    modeAvg: 'Your average balance across those snapshots counts.',
    step3Title: 'SOL to your wallet',
    step3Text: 'At the end of each round, {percent}% of the pot is split by share and sent straight to your wallet. Nothing to claim.',
    ruleMin: 'Minimum balance to qualify: **{x} {sym}**',
    rulePayout: 'Amounts below **{x} SOL** are saved up and paid out later.',
    ruleEmpty: 'Wallets with 0 SOL first need at least **{x} SOL** in rewards (a Solana network rule).',
    ruleExcluded: 'Pools, the bonding curve and project wallets are **excluded**.',
    ruleReserve: '**{x} SOL** stays in the reward wallet to pay network fees.',
    historyTitle: 'Latest payouts',
    historyEmpty: 'No payouts yet. The first round is running.',
    thRound: 'Round',
    thTime: 'Time',
    thPot: 'Distributed',
    thWallets: 'Wallets',
    thTx: 'Transactions',
    trTitle: 'Transparency',
    trRewardWallet: 'Reward wallet',
    trMint: 'Token address',
    trExcluded: 'Excluded from rewards',
    trExcludedHint: 'Pools, the bonding curve and project wallets are not people, so they receive nothing.',
    trNoneExcluded: 'None in the latest snapshot.',
    reasonListe: 'Project wallet',
    reasonProgramm_konto: 'Program account (pool / curve)',
    copy: 'Copy',
    copied: 'Copied',
    explorer: 'Explorer',
    disclaimer: 'Rewards come only from fees that arrive in the reward wallet. Amounts are not guaranteed and can be zero. This is not financial advice and not a promise of returns.',
    updated: 'Updated {time}',
    netDevnet: 'Devnet · test money',
    netTestnet: 'Testnet · test money',
    netLocalnet: 'Local test network',
    netDemo: 'Demo · simulated data',
    netMain: 'Solana mainnet',
    invalidAddress: 'That is not a valid Solana address.',
    loadError: 'Could not load data. Retrying…',
    everyMin: '{n} minutes', everyMin1: 'minute',
    everyHour: '{n} hours', everyHour1: 'hour',
    everyDay: '{n} days', everyDay1: 'day',
  },
  de: {
    eyebrow: 'Holder-Belohnungen',
    buy: '{sym} kaufen',
    website: 'Webseite',
    headlineA: '{sym} halten.',
    headlineB: 'SOL verdienen.',
    lead: '{everyCap} gehen {percent} % des Belohnungstopfs an alle Holder, anteilig nach ihrem Bestand. Jede Auszahlung ist on-chain und nachprüfbar.',
    statDistributed: 'Bisher verteilt',
    statPot: 'Belohnungstopf jetzt',
    statHolders: 'Holder',
    statNext: 'Nächste Auszahlung in',
    distributedSub: 'Transaktionen: {tx} · Runden: {rounds}',
    potSub: '{x} SOL in der Auszahl-Wallet',
    holdersSub: 'Bisher bezahlte Wallets: {n}',
    nextSub: 'Runde {id}',
    nextRunning: 'Wird ausgezahlt …',
    checkerTitle: 'Deine Wallet prüfen',
    checkerHint: 'Füge deine Wallet-Adresse ein. Nichts verbinden, nichts signieren: Diese Seite liest nur.',
    checkerPlaceholder: 'Deine Solana-Wallet-Adresse',
    checkerButton: 'Prüfen',
    wCounted: 'Gezählter Bestand',
    wShare: 'Anteil an allen Holdern',
    wNext: 'Nächste Auszahlung (geschätzt)',
    wPaid: 'Insgesamt erhalten',
    wOwed: 'Angespart, noch nicht gezahlt',
    wPayouts: 'Deine letzten Auszahlungen',
    wNoPayouts: 'Noch keine Auszahlungen.',
    wNoteUnknown: 'Diese Wallet hält gerade keine gezählten Tokens.',
    wNoteExcluded: 'Diese Adresse ist von Belohnungen ausgeschlossen (Pool, Kurve oder Projekt-Wallet).',
    wNoteOwed: 'Kleine Beträge werden angespart und überwiesen, sobald sie den Mindestbetrag erreichen.',
    roundShort: 'Runde {id}',
    howTitle: 'So funktioniert’s',
    step1Title: 'Gebühren füllen den Topf',
    step1Text: 'Handelsgebühren landen in einer öffentlichen Auszahl-Wallet. Jeder kann sie im Explorer verfolgen.',
    step2Title: 'Zufällige Snapshots',
    step2Text: '{k}× pro Runde, zu zufälligen Zeitpunkten, hält der Bot den Bestand aller Holder fest. {mode}',
    modeMin: 'Es zählt dein niedrigster Bestand aus diesen Snapshots. Kurz vorher kaufen bringt also nichts.',
    modeAvg: 'Es zählt dein durchschnittlicher Bestand aus diesen Snapshots.',
    step3Title: 'SOL direkt in deine Wallet',
    step3Text: 'Am Ende jeder Runde werden {percent} % des Topfs nach Anteil aufgeteilt und direkt an deine Wallet geschickt. Nichts abzuholen.',
    ruleMin: 'Mindestbestand für Belohnungen: **{x} {sym}**',
    rulePayout: 'Beträge unter **{x} SOL** werden angespart und später ausgezahlt.',
    ruleEmpty: 'Wallets mit 0 SOL brauchen zuerst mindestens **{x} SOL** an Belohnungen (eine Regel des Solana-Netzes).',
    ruleExcluded: 'Pools, Bonding Curve und Projekt-Wallets sind **ausgeschlossen**.',
    ruleReserve: '**{x} SOL** bleiben für Netzwerkgebühren in der Auszahl-Wallet.',
    historyTitle: 'Letzte Auszahlungen',
    historyEmpty: 'Noch keine Auszahlungen. Die erste Runde läuft.',
    thRound: 'Runde',
    thTime: 'Zeit',
    thPot: 'Verteilt',
    thWallets: 'Wallets',
    thTx: 'Transaktionen',
    trTitle: 'Transparenz',
    trRewardWallet: 'Auszahl-Wallet',
    trMint: 'Token-Adresse',
    trExcluded: 'Von Belohnungen ausgeschlossen',
    trExcludedHint: 'Pools, die Bonding Curve und Projekt-Wallets sind keine Menschen und bekommen deshalb nichts.',
    trNoneExcluded: 'Im letzten Snapshot keine.',
    reasonListe: 'Projekt-Wallet',
    reasonProgramm_konto: 'Programmkonto (Pool / Kurve)',
    copy: 'Kopieren',
    copied: 'Kopiert',
    explorer: 'Explorer',
    disclaimer: 'Belohnungen kommen nur aus Gebühren, die in der Auszahl-Wallet ankommen. Beträge sind nicht garantiert und können null sein. Keine Finanzberatung und kein Renditeversprechen.',
    updated: 'Aktualisiert {time}',
    netDevnet: 'Devnet · Testgeld',
    netTestnet: 'Testnet · Testgeld',
    netLocalnet: 'Lokales Testnetz',
    netDemo: 'Demo · simulierte Daten',
    netMain: 'Solana Mainnet',
    invalidAddress: 'Das ist keine gültige Solana-Adresse.',
    loadError: 'Daten konnten nicht geladen werden. Neuer Versuch …',
    everyMin: 'alle {n} Minuten', everyMin1: 'jede Minute',
    everyHour: 'alle {n} Stunden', everyHour1: 'jede Stunde',
    everyDay: 'alle {n} Tage', everyDay1: 'jeden Tag',
  },
};

let lang = localStorage.getItem('lang') || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
let stats = null;
let lastWallet = null;

const $ = (id) => document.getElementById(id);
const t = (key, vars = {}) =>
  (I18N[lang][key] ?? I18N.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

// ---------- Formatierung ----------
const nf = (opts) => new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', opts);

function solNumber(lamports) {
  return Number(BigInt(lamports || '0')) / 1e9;
}
function fmtSol(lamports, withUnit = true) {
  const n = solNumber(lamports);
  const digits = n === 0 ? 0 : n >= 100 ? 2 : n >= 1 ? 3 : n >= 0.01 ? 4 : 6;
  return nf({ minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits }).format(n) + (withUnit ? ' SOL' : '');
}
function fmtToken(raw, decimals) {
  const n = Number(BigInt(raw || '0')) / 10 ** decimals;
  return nf({ maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n);
}
const fmtInt = (n) => nf().format(n);
const fmtTime = (ts) =>
  new Date(ts).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function everyText(minutes) {
  const unit = minutes % 1440 === 0 ? ['Day', minutes / 1440] : minutes % 60 === 0 ? ['Hour', minutes / 60] : ['Min', minutes];
  const s = unit[1] === 1 ? t(`every${unit[0]}1`) : t(`every${unit[0]}`, { n: unit[1] });
  return s;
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

/** "Text **fett** Text" sicher in DOM-Knoten umwandeln (kein innerHTML). */
function richText(str) {
  const frag = document.createDocumentFragment();
  str.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (part.startsWith('**') && part.endsWith('**')) frag.append(el('strong', {}, part.slice(2, -2)));
    else if (part) frag.append(part);
  });
  return frag;
}

function txLink(sig) {
  return el('a', { href: explorer('tx', sig), target: '_blank', rel: 'noopener noreferrer' }, short(sig));
}

// ---------- Rendern ----------
function applyStaticTexts() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((n) => (n.textContent = t(n.dataset.i18n)));
  document.querySelectorAll('[data-i18n-placeholder]').forEach((n) => (n.placeholder = t(n.dataset.i18nPlaceholder)));
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
}

function render() {
  applyStaticTexts();
  if (!stats) return;
  const { token, rules } = stats;
  const sym = `$${token.symbol}`;

  document.title = `${token.name} (${sym}) · Holder Rewards`;
  const mark = $('brand-mark');
  if (token.logo) {
    if (!mark.querySelector('img')) mark.replaceChildren(el('img', { src: token.logo, alt: '' }));
    mark.classList.add('has-logo');
  } else {
    mark.textContent = token.symbol.slice(0, 1).toUpperCase();
  }

  const L = stats.links || {};
  const ext = { target: '_blank', rel: 'noopener noreferrer' };
  const linkItems = [];
  if (L.buy) linkItems.push(el('a', { class: 'btn', href: L.buy, ...ext }, t('buy', { sym })));
  for (const [key, label] of [['x', 'X'], ['telegram', 'Telegram'], ['website', t('website')]]) {
    if (L[key]) linkItems.push(el('a', { class: 'btn-outline', href: L[key], ...ext }, label));
  }
  $('hero-links').replaceChildren(...linkItems);
  $('hero-links').hidden = linkItems.length === 0;
  $('brand-name').textContent = token.name;
  $('brand-symbol').textContent = sym;

  const net = $('net-badge');
  net.hidden = false;
  net.classList.toggle('is-main', stats.cluster === 'mainnet-beta');
  net.textContent = {
    'mainnet-beta': t('netMain'),
    devnet: t('netDevnet'),
    testnet: t('netTestnet'),
    demo: t('netDemo'),
  }[stats.cluster] ?? t('netLocalnet');

  const h1 = $('headline');
  h1.replaceChildren(t('headlineA', { sym }) + ' ', el('span', { class: 'hl' }, t('headlineB')));
  const every = everyText(rules.roundMinutes);
  $('lead').textContent = t('lead', {
    every,
    everyCap: every.charAt(0).toUpperCase() + every.slice(1),
    percent: fmtInt(rules.distributePercent),
  });

  // Kennzahlen
  $('stat-distributed').textContent = fmtSol(stats.totals.distributedLamports);
  $('stat-distributed-sub').textContent = t('distributedSub', {
    tx: fmtInt(stats.totals.payoutTxs),
    rounds: fmtInt(stats.totals.rounds),
  });
  $('stat-pot').textContent = fmtSol(stats.wallet.potLamports);
  $('stat-pot-sub').textContent = t('potSub', { x: fmtSol(stats.wallet.balanceLamports, false) });
  $('stat-holders').textContent = stats.holders == null ? '–' : fmtInt(stats.holders);
  $('stat-holders-sub').textContent = t('holdersSub', { n: fmtInt(stats.totals.walletsPaid) });
  $('stat-next-sub').textContent = stats.round ? t('nextSub', { id: stats.round.id }) : '';
  tickCountdown();

  // So funktioniert's
  $('step2-text').textContent = t('step2Text', {
    k: rules.snapshotsPerRound,
    mode: t(rules.weightMode === 'avg' ? 'modeAvg' : 'modeMin'),
  });
  $('step3-text').textContent = t('step3Text', { percent: fmtInt(rules.distributePercent) });
  const ruleItems = [];
  if (Number(rules.minTokenBalance) > 0) {
    ruleItems.push(t('ruleMin', { x: nf().format(Number(rules.minTokenBalance)), sym }));
  }
  ruleItems.push(t('rulePayout', { x: nf({ maximumFractionDigits: 9 }).format(Number(rules.minPayoutSol)) }));
  if (Number(rules.emptyWalletMinSol) > 0) {
    ruleItems.push(t('ruleEmpty', { x: nf({ maximumFractionDigits: 9 }).format(Number(rules.emptyWalletMinSol)) }));
  }
  ruleItems.push(t('ruleExcluded'));
  ruleItems.push(t('ruleReserve', { x: nf({ maximumFractionDigits: 9 }).format(Number(rules.reserveSol)) }));
  $('rules').replaceChildren(...ruleItems.map((r) => el('li', {}, richText(r))));

  // Verlauf
  const rows = stats.rounds.filter((r) => BigInt(r.paidLamports) > 0n || BigInt(r.potLamports) > 0n);
  $('history-empty').hidden = rows.length > 0;
  $('history-body').replaceChildren(
    ...rows.map((r) =>
      el(
        'tr',
        {},
        el('td', {}, `#${r.id}`),
        el('td', {}, fmtTime(r.endedAt)),
        el('td', { class: 'num' }, fmtSol(r.paidLamports)),
        el('td', { class: 'num' }, fmtInt(r.paidWallets)),
        el('td', { class: 'txs' }, ...(r.txs.length ? r.txs.map(txLink) : ['–'])),
      ),
    ),
  );

  // Transparenz
  $('tr-reward').textContent = stats.rewardWallet;
  $('tr-reward-link').href = explorer('account', stats.rewardWallet);
  $('tr-mint').textContent = token.mint;
  $('tr-mint-link').href = explorer('token', token.mint);
  const ex = stats.excluded || [];
  $('tr-excluded').replaceChildren(
    ...(ex.length
      ? ex.map((e) =>
          el(
            'li',
            {},
            el('a', { href: explorer('account', e.owner), target: '_blank', rel: 'noopener noreferrer', class: 'mono' }, short(e.owner)),
            el('span', { class: 'tag' }, t(`reason${e.reason.charAt(0).toUpperCase()}${e.reason.slice(1)}`)),
            el('span', { class: 'amount' }, `${fmtToken(e.amount, token.decimals)} ${sym}`),
          ),
        )
      : [el('li', { class: 'empty-item' }, t('trNoneExcluded'))]),
  );

  $('updated').textContent = t('updated', { time: new Date(stats.updatedAt).toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-US') });
  if (lastWallet) renderWallet(lastWallet);
}

function tickCountdown() {
  const out = $('stat-next');
  if (!stats?.round) {
    out.textContent = '–';
    return;
  }
  const ms = stats.round.endsAt - Date.now();
  if (ms <= 0) {
    out.textContent = t('nextRunning');
    return;
  }
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  out.textContent = h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

function renderWallet(w) {
  const dec = stats?.token.decimals ?? 0;
  const sym = stats ? `$${stats.token.symbol}` : '';
  $('w-counted').textContent = `${fmtToken(w.countedBalance, dec)} ${sym}`;
  $('w-share').textContent = `${nf({ maximumFractionDigits: 4 }).format(w.sharePercent)} %`;
  $('w-next').textContent = BigInt(w.estimatedNextLamports) > 0n ? `≈ ${fmtSol(w.estimatedNextLamports)}` : '–';
  $('w-paid').textContent = fmtSol(w.paidLamports);
  $('w-owed').textContent = fmtSol(w.owedLamports);

  const note = $('w-note');
  let noteKey = null;
  if (w.excluded) noteKey = 'wNoteExcluded';
  else if (BigInt(w.countedBalance) === 0n) noteKey = 'wNoteUnknown';
  else if (BigInt(w.owedLamports) > 0n) noteKey = 'wNoteOwed';
  note.hidden = !noteKey;
  if (noteKey) note.textContent = t(noteKey);

  $('w-payouts').replaceChildren(
    ...(w.payouts.length
      ? w.payouts.map((p) =>
          el(
            'li',
            {},
            el('span', { class: 'muted' }, `${fmtTime(p.ts)} · ${t('roundShort', { id: p.roundId })}`),
            el('span', {}, el('span', { class: 'amount' }, `+${fmtSol(p.lamports)}`), '  ', txLink(p.sig)),
          ),
        )
      : [el('li', { class: 'empty-item' }, t('wNoPayouts'))]),
  );
  $('checker-result').hidden = false;
}

// ---------- Daten laden ----------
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
  const btn = document.querySelector('#checker-form button');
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
document.querySelectorAll('.lang button').forEach((b) =>
  b.addEventListener('click', () => {
    lang = b.dataset.lang;
    localStorage.setItem('lang', lang);
    render();
  }),
);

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

const saved = localStorage.getItem('wallet');
if (saved) $('checker-input').value = saved;

applyStaticTexts();
loadStats().then(() => {
  if (saved) checkWallet(saved);
});
setInterval(loadStats, 15_000);
setInterval(tickCountdown, 1_000);
setInterval(() => lastWallet && checkWallet(lastWallet.address), 60_000);
