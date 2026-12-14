// Liest Name, Symbol und Logo eines Tokens direkt aus der Blockchain.
// Token-2022 (neue pump.fun-Coins): Metadaten stehen im Token selbst.
// Klassische SPL-Tokens: Metadaten stehen im Metaplex-Konto.
import { PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, getTokenMetadata } from '@solana/spl-token';

const METAPLEX = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

function readString(buf, offset) {
  const len = buf.readUInt32LE(offset);
  const text = buf.subarray(offset + 4, offset + 4 + len).toString('utf8').replace(/\0/g, '').trim();
  return [text, offset + 4 + len];
}

const ipfsToHttps = (u) => (u.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${u.slice(7)}` : u);
const GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.io/ipfs/', 'https://dweb.link/ipfs/'];

/** Lädt eine Adresse; bei IPFS-Links werden mehrere öffentliche Gateways nacheinander probiert. */
export async function fetchWithIpfsFallback(url, timeoutMs = 8000) {
  const u = ipfsToHttps(String(url || '').trim());
  if (!/^https:\/\//.test(u)) throw new Error('keine https-Adresse');
  const m = u.match(/\/ipfs\/(.+)$/);
  const candidates = m ? [u, ...GATEWAYS.map((g) => g + m[1]).filter((x) => x !== u)] : [u];
  let lastErr;
  for (const c of candidates) {
    try {
      const res = await fetch(c, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchImage(uri) {
  try {
    const res = await fetchWithIpfsFallback(uri);
    if ((res.headers.get('content-type') || '').startsWith('image/')) return ipfsToHttps(uri);
    const json = await res.json();
    const img = ipfsToHttps(String(json.image || ''));
    return /^https:\/\//.test(img) ? img : '';
  } catch {
    return '';
  }
}

/** Lädt das Logo herunter (für die Webseite, damit Besucher nicht von IPFS abhängen). */
export async function downloadLogo(url) {
  const res = await fetchWithIpfsFallback(url, 15000);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!/^image\/(png|jpeg|gif|webp)$/.test(type)) throw new Error(`Logo-Format nicht erlaubt: ${type}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > 3 * 1024 * 1024) throw new Error('Logo größer als 3 MB');
  return { type, body };
}

/** @returns {Promise<{name: string, symbol: string, uri: string, image: string} | null>} */
export async function loadTokenMetadata(connection, mint, programId) {
  let meta = null;
  if (programId.equals(TOKEN_2022_PROGRAM_ID)) {
    try {
      const m = await getTokenMetadata(connection, mint, 'confirmed', programId);
      if (m) meta = { name: m.name, symbol: m.symbol, uri: m.uri };
    } catch {}
  }
  if (!meta) {
    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from('metadata'), METAPLEX.toBuffer(), mint.toBuffer()],
      METAPLEX,
    );
    const info = await connection.getAccountInfo(pda, 'confirmed');
    if (info && info.data.length > 69) {
      try {
        const [name, o1] = readString(info.data, 1 + 32 + 32);
        const [symbol, o2] = readString(info.data, o1);
        const [uri] = readString(info.data, o2);
        meta = { name, symbol, uri };
      } catch {}
    }
  }
  if (!meta) return null;
  return { ...meta, image: await fetchImage(meta.uri) };
}
