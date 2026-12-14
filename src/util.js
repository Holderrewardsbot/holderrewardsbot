// Kleine Helfer ohne Abhängigkeiten.

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Bytes -> Base58 (für Transaktions-Signaturen). */
export function base58(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

/** Base58 -> Bytes (z. B. ein privater Schlüssel, wie Phantom ihn exportiert). */
export function base58Decode(str) {
  let n = 0n;
  for (const ch of str) {
    const v = B58.indexOf(ch);
    if (v < 0) throw new Error('Ungültiges Base58-Zeichen');
    n = n * 58n + BigInt(v);
  }
  const bytes = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const ch of str) {
    if (ch !== '1') break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

export const LAMPORTS_PER_SOL = 1_000_000_000n;

/** Lamports (BigInt oder String) -> lesbarer SOL-Betrag, z. B. "0.012345". */
export function formatSol(lamports, maxDecimals = 6) {
  const l = BigInt(lamports);
  const neg = l < 0n;
  const abs = neg ? -l : l;
  const whole = abs / LAMPORTS_PER_SOL;
  let frac = (abs % LAMPORTS_PER_SOL).toString().padStart(9, '0').slice(0, maxDecimals);
  frac = frac.replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}

/** Dezimalzahl als Text ("0.05") -> kleinste Einheit als BigInt, ohne Rundungsfehler. */
export function decimalToRaw(value, decimals) {
  const s = String(value ?? '0').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Ungültige Zahl: "${value}"`);
  const [whole, frac = ''] = s.split('.');
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fracPadded || '0');
}

export const solToLamports = (sol) => decimalToRaw(sol, 9);

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function log(...args) {
  console.log(new Date().toISOString().replace('T', ' ').slice(0, 19), ...args);
}

export function sumBig(values) {
  let s = 0n;
  for (const v of values) s += BigInt(v);
  return s;
}
