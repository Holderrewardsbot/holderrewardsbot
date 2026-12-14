// Reine Rechenlogik ohne Netzwerk: gut testbar (siehe test/rewards.test.js).

/**
 * Gewichtet jeden Holder anhand mehrerer Snapshots einer Runde.
 *  - "min": kleinster Bestand über alle Snapshots. Wer zwischendurch verkauft, bekommt nur den Rest.
 *           Kurz vor dem Snapshot kaufen und danach verkaufen lohnt sich so nicht.
 *  - "avg": Durchschnitt über alle Snapshots.
 * @param {{balances: Record<string,string>}[]} snapshots
 * @param {'min'|'avg'} mode
 * @param {bigint} minBalance  Mindestbestand (kleinste Einheit), darunter Gewicht 0
 * @returns {Map<string, bigint>}
 */
export function computeWeights(snapshots, mode = 'min', minBalance = 0n) {
  const weights = new Map();
  if (!snapshots.length) return weights;
  const owners = new Set();
  for (const s of snapshots) for (const o of Object.keys(s.balances)) owners.add(o);
  const k = BigInt(snapshots.length);

  for (const owner of owners) {
    let w;
    if (mode === 'avg') {
      let sum = 0n;
      for (const s of snapshots) sum += BigInt(s.balances[owner] ?? '0');
      w = sum / k;
    } else {
      w = null;
      for (const s of snapshots) {
        const b = BigInt(s.balances[owner] ?? '0');
        if (w === null || b < w) w = b;
      }
    }
    if (w > 0n && w >= minBalance) weights.set(owner, w);
  }
  return weights;
}

/**
 * Teilt den Topf anteilig nach Gewicht auf (abgerundet, Rest bleibt in der Wallet).
 * @returns {{shares: Map<string, bigint>, totalWeight: bigint, dust: bigint}}
 */
export function allocate(pot, weights) {
  const shares = new Map();
  let totalWeight = 0n;
  for (const w of weights.values()) totalWeight += w;
  if (pot <= 0n || totalWeight === 0n) return { shares, totalWeight, dust: pot > 0n ? pot : 0n };

  let given = 0n;
  for (const [owner, w] of weights) {
    const s = (pot * w) / totalWeight;
    if (s > 0n) {
      shares.set(owner, s);
      given += s;
    }
  }
  return { shares, totalWeight, dust: pot - given };
}

/**
 * Wer bekommt jetzt eine Überweisung? Kleine Beträge werden angespart, bis sie sich lohnen.
 * Solana-Regel: Eine leere Wallet (0 SOL) muss mindestens den "Rent-Exempt"-Betrag bekommen
 * (Dez. 2026: 0.0003296 SOL, wird live vom Netz abgefragt), sonst schlägt die Überweisung fehl.
 * @param {Map<string, bigint>} owed            angesparte Beträge je Wallet
 * @param {Map<string, bigint>} accountLamports aktueller SOL-Stand der Empfänger
 */
export function selectPayouts(owed, accountLamports, { minPayout, rentExemptMin }) {
  const payable = [];
  const skipped = [];
  for (const [to, amount] of owed) {
    if (amount <= 0n) continue;
    if (amount < minPayout) {
      skipped.push({ to, lamports: amount, reason: 'unter_mindestbetrag' });
      continue;
    }
    const lamports = accountLamports.get(to) ?? 0n;
    if (lamports === 0n && amount < rentExemptMin) {
      skipped.push({ to, lamports: amount, reason: 'leere_wallet_rent' });
      continue;
    }
    payable.push({ to, lamports: amount });
  }
  payable.sort((a, b) => (b.lamports > a.lamports ? 1 : b.lamports < a.lamports ? -1 : 0));
  return { payable, skipped };
}

/**
 * Wie viel darf diese Runde verteilt werden?
 * owedTotal = schon zugeteilte, aber noch nicht ausgezahlte Beträge (liegen noch in der Wallet).
 */
export function computePot({ balance, reserve, owedTotal, percent }) {
  const available = balance - reserve - owedTotal;
  if (available <= 0n) return { available: 0n, pot: 0n };
  const pot = (available * BigInt(Math.round(percent * 100))) / 10000n;
  return { available, pot };
}
