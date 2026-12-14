// Liest alle Holder eines Tokens direkt aus der Solana-Blockchain.
import { PublicKey } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, getMint } from '@solana/spl-token';

/** Findet heraus, ob der Token das alte SPL-Token- oder das Token-2022-Programm nutzt. */
export async function loadMintInfo(connection, mint) {
  const info = await connection.getAccountInfo(mint, 'confirmed');
  if (!info) throw new Error(`Token ${mint.toBase58()} existiert in diesem Netz nicht.`);
  const programId = info.owner;
  if (!programId.equals(TOKEN_PROGRAM_ID) && !programId.equals(TOKEN_2022_PROGRAM_ID)) {
    throw new Error(`${mint.toBase58()} ist kein SPL-Token (Owner: ${programId.toBase58()}).`);
  }
  const m = await getMint(connection, mint, 'confirmed', programId);
  return { programId, decimals: m.decimals, supply: m.supply };
}

/**
 * Snapshot aller Holder.
 * Ein Token-Konto ist so aufgebaut: [0..32] Mint, [32..64] Besitzer, [64..72] Menge.
 * Wir laden nur Besitzer + Menge (40 Bytes) pro Konto, das spart viel Bandbreite.
 *
 * Ausgeschlossen werden:
 *  - Adressen aus EXCLUDE_WALLETS (z. B. deine Dev-Wallet)
 *  - "Off-curve"-Besitzer (PDAs). Das sind Programmkonten wie Bonding Curve oder
 *    Liquiditätspools, also keine echten Menschen. Abschaltbar mit EXCLUDE_OFF_CURVE=false.
 */
export async function takeSnapshot(connection, mint, programId, { exclude, excludeOffCurve }) {
  const filters = [{ memcmp: { offset: 0, bytes: mint.toBase58() } }];
  if (programId.equals(TOKEN_PROGRAM_ID)) filters.push({ dataSize: 165 });

  const accounts = await connection.getProgramAccounts(programId, {
    commitment: 'confirmed',
    dataSlice: { offset: 32, length: 40 },
    filters,
  });

  const balances = {};
  const excluded = {};
  let totalBalance = 0n;

  for (const { account } of accounts) {
    const data = account.data;
    if (data.length < 40) continue;
    const amount = data.readBigUInt64LE(32);
    if (amount === 0n) continue;
    const ownerBytes = data.subarray(0, 32);
    const owner = new PublicKey(ownerBytes).toBase58();

    let reason = null;
    if (exclude.has(owner)) reason = 'liste';
    else if (excludeOffCurve && !PublicKey.isOnCurve(ownerBytes)) reason = 'programm_konto';
    if (reason) {
      excluded[owner] = { reason, amount: (BigInt(excluded[owner]?.amount ?? 0) + amount).toString() };
      continue;
    }
    balances[owner] = (BigInt(balances[owner] ?? '0') + amount).toString();
    totalBalance += amount;
  }

  return {
    ts: Date.now(),
    balances,
    excluded,
    tokenAccounts: accounts.length,
    holders: Object.keys(balances).length,
    totalBalance: totalBalance.toString(),
  };
}
