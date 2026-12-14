# Holder Rewards

Verteilt SOL anteilig an die Holder eines Solana-Tokens und zeigt alles auf einer Webseite.

- **Bot**: macht pro Runde mehrere zufällige Snapshots aller Holder, berechnet die Anteile und schickt SOL in Sammel-Transaktionen.
- **Webseite**: Kennzahlen, Countdown, Wallet-Abfrage, Verlauf mit Explorer-Links, Liste der ausgeschlossenen Adressen. Deutsch und Englisch. Nur lesend: Niemand muss seine Wallet verbinden.

## Schnellstart

**→ Schritt für Schritt: [START-HIER.md](START-HIER.md)**. Kurz: Doppelklick auf `START.bat`, dann Menü 1 (Einrichtung). Der Assistent fragt alles ab, prüft es live und schreibt die `.env`.

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.9 (aktuelle LTS).

```
npm install
npm run menu      # Startmenü (das Gleiche wie START.bat)
npm run setup     # Einrichtungs-Assistent
npm run check     # alles prüfen, sendet nichts
npm test          # 16 Tests, ohne Netz
npm run demo      # Webseite mit simulierten Daten: http://localhost:3000
```

Weitere Befehle: `npm run live` / `npm run testmode` (umschalten), `npm run withdraw` (SOL abziehen), `npm run wallet:export` (Schlüssel anzeigen), `npm run cloud:env` (Variablen für Cloud-Hosting).

### Test auf dem Devnet (Spielgeld)

1. `npm run devnet:setup` legt eine Auszahl-Wallet an. Beim ersten Mal sagt es dir, welche Adresse Devnet-SOL braucht.
2. Hol dir für diese Adresse mindestens 0.1 Devnet-SOL. Der alte Weg (`solana airdrop`) ist seit 2026 geschlossen. Möglichkeiten:
   - **https://0tx.io/drip**: 0.1 SOL pro Tag ohne Anmeldung, per HTTP-Aufruf:
     ```powershell
     Invoke-RestMethod -Method Post -Uri https://0tx.io/drip/v1/sol -ContentType 'application/json' -Body '{"devnet_address":"DEINE_ADRESSE"}'
     ```
   - https://www.devnetfaucet.org (20 SOL, GitHub-Anmeldung)
   - https://faucet.solana.com (teils GitHub-Konto mit Aktivität nötig)
3. `npm run devnet:setup` noch einmal: erstellt Test-Token, 7 Holder, einen „Pool“ (PDA) und schreibt die `.env`.
4. `npm run round:dry` zeigt, wer wie viel bekäme. Es wird nichts gesendet.
5. `npm run devnet:e2e` ist der echte Test. Ablauf: Snapshot, dann verkauft `holder-2` 80 % an eine neue Wallet, dann zweiter Snapshot, dann Auszahlung. Danach prüft das Skript on-chain, ob jede Wallet genau den gebuchten Betrag bekommen hat.
6. `npm start` lässt Bot und Webseite dauerhaft laufen (Runden à 3 Minuten).

Die Testumgebung prüft absichtlich alle Sonderfälle: Pool und Dev-Wallet sind ausgeschlossen, `holder-6` liegt unter dem Mindestbestand, und `holder-5` bekommt so wenig, dass sein Betrag angespart wird (Solana-Regel für leere Wallets).

### Holder eines beliebigen Tokens ansehen (nur lesen)

```
npm run snapshot -- <TOKEN_MINT>
```

## Woher kommt das Geld?

Der Bot verteilt, was in der **Auszahl-Wallet** liegt, abzüglich `RESERVE_SOL` und bereits zugeteilter, noch nicht gezahlter Beträge. Wie die SOL dorthin kommen, ist dir überlassen, zum Beispiel:

- Creator-Gebühren von pump.fun abholen und an die Auszahl-Wallet schicken
- Einnahmen aus einem Produkt
- manuell einzahlen

Das automatische Abholen der pump.fun-Gebühren ist **nicht** eingebaut. Dafür bräuchte der Server den Schlüssel deiner Creator-Wallet, und das ist ein unnötiges Risiko.

## Wie gerechnet wird

1. Eine Runde dauert `ROUND_MINUTES`. In dieser Zeit gibt es `SNAPSHOTS_PER_ROUND` Snapshots zu **zufälligen, geheimen** Zeitpunkten.
2. Gewicht je Wallet bei `WEIGHT_MODE=min`: der **niedrigste** Bestand über alle Snapshots. Wer kurz vor einem Snapshot kauft und danach verkauft, bekommt fast nichts.
3. Topf = (Wallet-Stand − Reserve − schon Zugeteiltes) × `DISTRIBUTE_PERCENT` %.
4. Anteil = Topf × eigenes Gewicht ÷ Summe aller Gewichte.
5. Beträge unter `MIN_PAYOUT_SOL` werden angespart. Wallets mit 0 SOL brauchen einen Mindestbetrag (Solana-Regel, Dez. 2026: 0,00033 SOL; der Bot fragt ihn live ab), sonst wird ebenfalls angespart.
6. Ausgezahlt wird in Transaktionen mit bis zu 20 Empfängern.

Automatisch ausgeschlossen sind: die Auszahl-Wallet, Burn-Adressen, alle **Programmkonten** (Bonding Curve, Liquiditätspools) und alles in `EXCLUDE_WALLETS`.

## Sicherheit

- **Eigene Wallet** nur für Belohnungen nehmen, nie deine Haupt- oder Creator-Wallet. Lass nur so viel SOL darin, wie verteilt werden soll.
- Die Keypair-Datei und `.env` sind geheim (`.gitignore` schützt sie vor Git).
- **Mainnet-Sperre**: Der Bot fragt beim Netz nach, welches es wirklich ist (Genesis-Hash). Mainnet läuft nur mit `ALLOW_MAINNET=true`.
- **Keine Doppelzahlungen**: Jede Transaktion wird gespeichert, bevor sie gesendet wird. Nach einem Absturz prüft der Bot, ob sie angekommen ist, und trägt sie nach oder verwirft sie. Eine Sperrdatei verhindert, dass zwei Bots gleichzeitig laufen.
- `DRY_RUN=true` rechnet alles durch, sendet aber nichts und speichert nichts.

## Auf Mainnet gehen (Checkliste)

1. Optional: alles auf dem Devnet ausprobieren (siehe oben).
2. Eigenen RPC-Zugang besorgen (z. B. Helius, kostenlos). Der öffentliche Mainnet-RPC ist für den Dauerbetrieb zu stark begrenzt.
3. `START.bat` → 1: Mainnet wählen. Der Assistent erstellt eine neue Auszahl-Wallet in `wallet/` und startet absichtlich im **Testmodus** (`DRY_RUN=true`).
4. Wallet-Datei sichern, etwas SOL an die Auszahl-Wallet schicken.
5. Menü 2 (prüfen) und 3 (Testlauf) ansehen.
6. Menü 5: LIVE schalten, dann Menü 4. Erst mit kleinem Betrag eine Runde beobachten.

## Betrieb

- Der Bot muss dauerhaft laufen. Anleitungen für Railway, eigenen Server (Skript mit systemd + Caddy/HTTPS) und eigenen PC: **[deploy/HOSTING.md](deploy/HOSTING.md)**. Neustarts sind ungefährlich, der Zustand liegt in `DATA_DIR/state.json`.
- Das Token-Logo wird einmal geladen (mit Ausweich-Gateways für IPFS) und von der Webseite selbst ausgeliefert.
- Webseite und Bot trennen (empfohlen): Auf dem Webserver läuft `npm run server` mit `REWARD_WALLET_ADDRESS` und **ohne** Schlüssel. Er liest `state.json` aus demselben `DATA_DIR`.
- Die JSON-Speicherung reicht für einige tausend Holder. Für deutlich mehr wäre eine Datenbank sinnvoll.

## Rechtliches

Wenn Holdern ein Anteil an Einnahmen versprochen wird, kann der Token in der EU als Wertpapier bzw. Krypto-Asset unter MiCA gelten (Whitepaper-/Prospektpflichten, BaFin). Dazu kommen Steuern für dich und die Holder. Lass das vor dem Start auf Mainnet von einer Fachperson prüfen. Die Webseite formuliert bewusst ohne Renditeversprechen.

## Dateien

| Datei | Zweck |
|---|---|
| `START.bat` | Doppelklick-Start unter Windows (installiert beim ersten Mal, öffnet das Menü) |
| `START-HIER.md` | Anleitung: was du eingeben musst |
| `scripts/menu.js` | Startmenü |
| `scripts/setup.js` | Einrichtungs-Assistent (schreibt `.env`, erstellt die Auszahl-Wallet) |
| `scripts/check.js` | Prüft Verbindung, Token, Guthaben, Modus |
| `scripts/set-mode.js` | LIVE ↔ Testmodus |
| `scripts/withdraw.js` | SOL aus der Auszahl-Wallet abziehen |
| `scripts/wallet-export.js`, `scripts/cloud-env.js` | Schlüssel für Phantom bzw. Variablen für Cloud-Hosting |
| `deploy/` | Hosting: Anleitung, Ubuntu-Installationsskript, systemd-Dienst, Windows-Autostart |
| `src/index.js` | Startet Bot + Webseite (`npm start`) |
| `src/metadata.js` | Liest Name, Symbol und Logo des Tokens aus der Blockchain |
| `src/engine.js` | Runden, Snapshots, Zuteilung, Auszahlung, Absturzsicherheit |
| `src/rewards.js` | Reine Rechenlogik (Gewichte, Anteile, Auswahl) |
| `src/snapshot.js` | Liest alle Holder aus der Blockchain (SPL Token und Token-2022) |
| `src/server.js` | Webserver + API (`/api/stats`, `/api/wallet/<adresse>`) |
| `src/config.js` | Einstellungen und Netz-Prüfung |
| `src/store.js` | Speichern/Laden des Zustands, Sperrdatei |
| `public/` | Webseite (HTML, CSS, JS) |
| `scripts/` (Rest) | Devnet-Setup, Sofort-Runde, Snapshot-Anzeige, Demo |
| `test/` | Tests mit nachgebautem Solana-Netz |
