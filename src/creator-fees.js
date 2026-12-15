// Holt die Creator-Fees eines pump.fun-Tokens ab und leitet sie an die Auszahl-Wallet weiter.
// Konten und Befehle laut github.com/pump-fun/pump-public-docs
// (docs/instructions/COLLECT_CREATOR_FEE.md, idl/pump.json, idl/pump_amm.json, Stand Nov. 2026).
//
// pump.fun sammelt die Fees in zwei Töpfen:
//   1. Bonding Curve: Pump-PDA ["creator-vault", creator], abgeholt mit collect_creator_fee_v2
//   2. Nach der Graduation (PumpSwap): WSOL-Konto der AMM-PDA ["creator_vault", creator],
//      abgeholt mit collect_coin_creator_fee
// Beide Befehle zahlen an die Creator-Wallet. Damit das Geld in der Auszahl-Wallet landet, überweist
// dieselbe Transaktion den abgeholten Betrag weiter. Alles oder nichts: scheitert ein Teil, passiert nichts.
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import {
  ACCOUNT_SIZE,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  AccountLayout,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';

export const PUMP_PROGRAM = new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
export const PUMP_AMM_PROGRAM = new PublicKey('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA');
export const PUMP_FEES_PROGRAM = new PublicKey('pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ');

const COLLECT_CREATOR_FEE_V2 = Buffer.from([207, 17, 138, 242, 4, 34, 19, 56]);
const COLLECT_COIN_CREATOR_FEE = Buffer.from([160, 57, 89, 42, 181, 139, 43, 66]);
const BONDING_CURVE_DISCRIMINATOR = Buffer.from([23, 183, 248, 55, 96, 216, 172, 96]);

/** Darunter lohnt das Abholen nicht (Transaktionsgebühr). 0,0005 SOL. */
export const MIN_CLAIM_LAMPORTS = 500_000n;

const seed = (s) => Buffer.from(s, 'utf8');
const pda = (seeds, programId) => PublicKey.findProgramAddressSync(seeds, programId)[0];

export const bondingCurveAddress = (mint) => pda([seed('bonding-curve'), mint.toBuffer()], PUMP_PROGRAM);
export const creatorVaultAddress = (creator) => pda([seed('creator-vault'), creator.toBuffer()], PUMP_PROGRAM);
export const ammVaultAuthority = (creator) => pda([seed('creator_vault'), creator.toBuffer()], PUMP_AMM_PROGRAM);
export const sharingConfigAddress = (mint) => pda([seed('sharing-config'), mint.toBuffer()], PUMP_FEES_PROGRAM);
const PUMP_EVENT_AUTHORITY = pda([seed('__event_authority')], PUMP_PROGRAM);
const AMM_EVENT_AUTHORITY = pda([seed('__event_authority')], PUMP_AMM_PROGRAM);

/**
 * Liest die Felder der Bonding Curve, die für die Creator-Fees zählen.
 * Layout (idl/pump.json, nach 8 Byte Kennung): 5×u64, complete@48, creator@49, is_mayhem_mode@81,
 * is_cashback_coin@82, quote_mint@83, creator_fee_bps@115, can_edit_creator_fee@123, is_holder_reward@124.
 * Ältere Konten sind kürzer: fehlende Felder zählen als "nicht gesetzt" bzw. SOL-gepaart.
 */
export function decodeBondingCurve(data) {
  const buf = Buffer.from(data);
  if (buf.length < 81 || !buf.subarray(0, 8).equals(BONDING_CURVE_DISCRIMINATOR)) {
    throw new Error('Das ist kein pump.fun-Token (keine Bonding Curve gefunden).');
  }
  const quote = buf.length >= 115 ? new PublicKey(buf.subarray(83, 115)) : PublicKey.default;
  return {
    complete: buf[48] === 1,
    creator: new PublicKey(buf.subarray(49, 81)),
    isCashbackCoin: buf.length > 82 && buf[82] === 1,
    quoteMint: quote.equals(PublicKey.default) ? NATIVE_MINT : quote,
    isHolderReward: buf.length > 124 && buf[124] === 1,
  };
}

const meta = (pubkey, isWritable = false) => ({ pubkey, isSigner: false, isWritable });

/** Bonding-Curve-Topf → Creator-Wallet. Ohne Unterschrift aufrufbar, das Geld geht immer an den Creator. */
export function collectCreatorFeeV2Instruction(creator) {
  const vault = creatorVaultAddress(creator);
  return new TransactionInstruction({
    programId: PUMP_PROGRAM,
    data: COLLECT_CREATOR_FEE_V2,
    keys: [
      meta(creator, true),
      meta(getAssociatedTokenAddressSync(NATIVE_MINT, creator, true), true),
      meta(vault, true),
      meta(getAssociatedTokenAddressSync(NATIVE_MINT, vault, true), true),
      meta(NATIVE_MINT),
      meta(TOKEN_PROGRAM_ID),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
      meta(PUMP_EVENT_AUTHORITY),
      meta(PUMP_PROGRAM),
    ],
  });
}

/** PumpSwap-Topf (WSOL) → WSOL-Konto der Creator-Wallet. */
export function collectCoinCreatorFeeInstruction(creator, creatorWsolAccount) {
  const authority = ammVaultAuthority(creator);
  return new TransactionInstruction({
    programId: PUMP_AMM_PROGRAM,
    data: COLLECT_COIN_CREATOR_FEE,
    keys: [
      meta(NATIVE_MINT),
      meta(TOKEN_PROGRAM_ID),
      meta(creator),
      meta(authority),
      meta(getAssociatedTokenAddressSync(NATIVE_MINT, authority, true), true),
      meta(creatorWsolAccount, true),
      meta(AMM_EVENT_AUTHORITY),
      meta(PUMP_AMM_PROGRAM),
    ],
  });
}

/**
 * Prüft beide Töpfe und plant die Abholung. Liest nur, sendet nichts.
 * @returns {Promise<{ amount: bigint, bondingCurve: bigint, pumpSwap: bigint, instructions: TransactionInstruction[],
 *   creatorSigns: boolean, skip?: string, curve?: object }>}
 *   skip ist gesetzt, wenn für diesen Token nichts abzuholen geht (Grund als Text).
 *   payer zahlt Gebühr und Kontomiete: normalerweise die Auszahl-Wallet, solange sie leer ist der Creator.
 */
export async function planCreatorFeeClaim(connection, { mint, creator, rewardWallet, payer = rewardWallet }) {
  const empty = { amount: 0n, bondingCurve: 0n, pumpSwap: 0n, instructions: [], creatorSigns: false };
  const vault = creatorVaultAddress(creator);
  const ammVault = getAssociatedTokenAddressSync(NATIVE_MINT, ammVaultAuthority(creator), true);
  const creatorWsol = getAssociatedTokenAddressSync(NATIVE_MINT, creator, true);
  const [curveInfo, vaultInfo, ammInfo, wsolInfo] = await connection.getMultipleAccountsInfo(
    [bondingCurveAddress(mint), vault, ammVault, creatorWsol],
    'confirmed',
  );
  if (!curveInfo) return { ...empty, skip: 'Keine pump.fun-Bonding-Curve für diesen Token gefunden.' };
  const curve = decodeBondingCurve(curveInfo.data);
  const base = { ...empty, curve };

  if (curve.isHolderReward) {
    return { ...base, skip: 'Der Token ist ein pump.fun-„Holder Rewards“-Coin: pump.fun verteilt die Creator-Fees selbst, hier gibt es nichts abzuholen.' };
  }
  if (curve.isCashbackCoin) return { ...base, skip: 'Der Token ist ein Cashback-Coin: die Creator-Fee geht an die Käufer.' };
  if (!curve.quoteMint.equals(NATIVE_MINT)) return { ...base, skip: 'Der Token ist nicht gegen SOL gehandelt; Abholen wird nur für SOL unterstützt.' };
  if (curve.creator.equals(sharingConfigAddress(mint))) {
    return { ...base, skip: 'Für den Token ist Fee-Sharing eingerichtet: pump.fun verteilt die Fees an die eingetragenen Wallets.' };
  }
  if (!curve.creator.equals(creator)) {
    return {
      ...base,
      skip:
        `Creator laut pump.fun ist ${curve.creator.toBase58()}, nicht ${creator.toBase58()}. ` +
        'Zum automatischen Abholen den Schlüssel dieser Creator-Wallet eintragen (Menü 1, Schritt 5 · beim Hoster CREATOR_WALLET_SECRET).',
    };
  }

  const vaultRent = vaultInfo ? BigInt(await connection.getMinimumBalanceForRentExemption(vaultInfo.data.length)) : 0n;
  const fromCurve = vaultInfo && BigInt(vaultInfo.lamports) > vaultRent ? BigInt(vaultInfo.lamports) - vaultRent : 0n;
  const fromSwap = ammInfo ? AccountLayout.decode(ammInfo.data).amount : 0n;
  const amount = fromCurve + fromSwap;
  if (amount < MIN_CLAIM_LAMPORTS) return { ...base, bondingCurve: fromCurve, pumpSwap: fromSwap, amount: 0n };

  const instructions = [];
  let forward = 0n;
  let creatorSigns = false;
  if (fromCurve > 0n) {
    instructions.push(collectCreatorFeeV2Instruction(creator));
    forward += fromCurve;
  }
  if (fromSwap > 0n) {
    // WSOL landet im WSOL-Konto des Creators und wird durch Schließen zu normalem SOL.
    // Legt die Auszahl-Wallet das Konto an, bekommt sie die Kontomiete über die Weiterleitung zurück.
    if (!wsolInfo) {
      instructions.push(createAssociatedTokenAccountIdempotentInstruction(payer, creatorWsol, creator, NATIVE_MINT));
      if (!payer.equals(creator)) forward += BigInt(await connection.getMinimumBalanceForRentExemption(ACCOUNT_SIZE));
    }
    instructions.push(collectCoinCreatorFeeInstruction(creator, creatorWsol));
    instructions.push(createCloseAccountInstruction(creatorWsol, creator, creator));
    forward += fromSwap;
    creatorSigns = true;
  }
  if (!creator.equals(rewardWallet)) {
    instructions.push(SystemProgram.transfer({ fromPubkey: creator, toPubkey: rewardWallet, lamports: forward }));
    creatorSigns = true;
  }
  return { ...base, amount, bondingCurve: fromCurve, pumpSwap: fromSwap, instructions, creatorSigns };
}
