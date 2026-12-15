# Start hier

Alles ist fertig gebaut. Du musst nur noch deine eigenen Daten eingeben und Geld in die Auszahl-Wallet legen.

## 1. Das brauchst du (einmalig)

| Was | Woher |
|---|---|
| **Node.js** | nodejs.org → Version „LTS“ herunterladen und installieren (alle Haken lassen) |
| ~~RPC-Zugang~~ | ✓ **Erledigt.** Dein Helius-Zugang ist gespeichert und getestet. |
| **Token-Adresse (CA)** | steht in der pump.fun-Adresse deines Coins: `pump.fun/coin/`**`DIESE-ADRESSE`** |
| **Dev-Wallet-Adresse(n)** | die Wallets, die nichts bekommen sollen (deine eigene, Team) |
| Optional: Links | X, Telegram, eigene Webseite |

## 2. Einrichten (ca. 5 Minuten)

1. **Doppelklick auf `START.bat`.** Beim ersten Mal werden Pakete installiert (1–2 Minuten).
2. Im Menü **1** wählen und die Fragen beantworten:

| Frage | Was du eingibst |
|---|---|
| Netz | Enter (Mainnet ist vorausgewählt) |
| RPC-Adresse | Enter (dein Helius-Zugang ist schon drin) |
| Token-Adresse | **deine CA**. Name, Symbol und Logo werden automatisch gelesen. Rechtsklick fügt im Fenster ein. |
| Name / Symbol | einfach Enter |
| Auszahl-Wallet | `1` = neue Wallet erstellen (empfohlen) |
| Creator-Fees | `1` und den **privaten Schlüssel deiner Creator-Wallet** einfügen (die Wallet, mit der du den Coin erstellt hast). Der Assistent prüft, ob sie wirklich der Creator ist. Ab dann holt der Bot die Fees selbst ab. |
| Wallets, die nichts bekommen | weitere Team-Wallets, mehrere mit Komma (die Creator-Wallet ist automatisch ausgeschlossen). Der Assistent zeigt dir die größten Holder als Hilfe. |
| Regeln | Enter übernimmt die Vorschläge: alle 30 Minuten, 100 % des Topfs |
| Links | Der Kaufen-Link ist schon ausgefüllt, X/Telegram eintragen, Rest mit Enter |

3. **Wallet sichern.** Die neue Auszahl-Wallet liegt in `wallet/reward-wallet.json`. Kopiere die Datei auf einen USB-Stick. Oder: Menü **8** zeigt den Schlüssel zum Import in Phantom. Ohne Backup ist das Guthaben bei einem PC-Defekt weg.

## 3. Geld in den Belohnungstopf

- Die Adresse der Auszahl-Wallet steht am Ende der Einrichtung und in Menü **2**.
- Mit Creator-Schlüssel musst du **nichts einzahlen**: Die Gebühr für die erste Abholung zahlt die Creator-Wallet (sie braucht dafür ca. 0,002 SOL), danach bezahlt der Topf seine Gebühren selbst. Ohne Creator-Schlüssel: etwas SOL dorthin schicken (z. B. 0,05).
- **Creator-Gebühren holt der Bot selbst:** Am Ende jeder Runde holt er sie bei pump.fun ab (vor und nach der Graduation) und legt sie in denselben Topf. Abholen und Weiterleiten passieren in einer einzigen Transaktion. Menü **2** zeigt, wie viel gerade abholbar ist.
- **Wichtig beim Erstellen auf pump.fun:** **keinen** „Holder Rewards“-Coin erstellen. Dann verteilt pump.fun die Fees selbst und bei diesem Bot kommt nichts an.
- Nimm für den Launch am besten eine **eigene, neue Wallet**. Ihr Schlüssel liegt später auch bei Render, und pump.fun sammelt Fees pro Creator-Wallet (Fees anderer Coins derselben Wallet würden mit verteilt).

## 4. Testen, dann live

| Menü | Was passiert |
|---|---|
| **2** Alles prüfen | Muss am Ende „Alles bereit“ zeigen |
| **3** Testlauf | Zeigt, wer wie viel bekäme. Es wird **nichts** gesendet. |
| **5** LIVE schalten | `LIVE` eintippen. Ab jetzt zahlt der Bot wirklich aus. |
| **4** Bot + Webseite starten | Webseite: http://localhost:3000. Das Fenster offen lassen. |

Tipp: Lege zuerst nur wenig SOL hinein (z. B. 0,1) und schau dir eine Runde an.
Beim ersten Start fragt Windows evtl. nach der Firewall: „Private Netzwerke“ zulassen reicht.

## 5. Online stellen

Deine Webseite läuft schon: **https://holderrewardsbot.onrender.com**, im **Vorstart-Modus** (ohne Token zeigt sie die Regeln und „Launch in preparation“, der Bot wartet).

Nach dem Token-Launch, damit sie live geht:

1. Schritte 2 bis 4 oben (Menü 1, Wallet sichern, Menü 2 + 3, Menü 5 LIVE).
2. Menü **H** → `ZEIGEN` → alles kopieren.
3. render.com → Dienst *holderrewardsbot* → **Environment** → **Edit** → alle alten Zeilen löschen → **Add from .env** → einfügen → **Save, rebuild and deploy**.
4. Nach 2–3 Minuten zeigt die Seite deinen Token, die Runden-Uhr läuft. Den Bot auf dem PC dann **nicht** zusätzlich live laufen lassen.

Andere Wege (Railway, eigener Server, eigener PC): **[deploy/HOSTING.md](deploy/HOSTING.md)**

---

## Das Menü

| | |
|---|---|
| **1** | Einrichten / Einstellungen ändern (Werte sind vorausgefüllt, Verlauf bleibt erhalten) |
| **2** | Alles prüfen (Verbindung, Token, Guthaben, Modus) |
| **3** | Testlauf: eine Runde berechnen, nichts senden |
| **4** | Bot + Webseite starten (Beenden: `Strg+C`, der laufende Schritt wird sauber beendet) |
| **5** | LIVE ↔ Testmodus umschalten |
| **6** | Nur die Webseite starten |
| **7** | SOL aus der Auszahl-Wallet abziehen (z. B. wenn du aufhörst) |
| **8** | Privaten Schlüssel anzeigen (Backup / Phantom) |
| **9** | Demo-Webseite mit Beispieldaten |
| **C** | Nur den Creator-Schlüssel eintragen (pump.fun-Fees automatisch abholen) |
| **H** | Einstellungen zum Einfügen bei Render |

## Wenn etwas nicht klappt

| Meldung | Lösung |
|---|---|
| „Node.js ist nicht installiert“ | Node.js installieren, dann `START.bat` neu öffnen |
| „Keine Verbindung“ beim RPC | helius.dev → Dashboard prüfen (Key aktiv, Limit nicht erreicht). Neuen Key: komplette URL mit `api-key=` einfügen |
| „Der Bot läuft gerade“ (Menü 7) | Zuerst das Bot-Fenster schließen |
| Webseite: „Next payout –“ | Der Bot läuft nicht, nur die Webseite (Menü 4 statt 6) |
| Webseite: „Launch in preparation“ | Vorstart-Modus: `TOKEN_MINT` ist leer. Menü 1 ausführen (bei Render: Variablen neu einfügen) |
| „reicht nur für Reserve“ | Mehr SOL in die Auszahl-Wallet legen, oder warten, bis Creator-Fees anfallen |
| „Creator-Fees werden nicht automatisch abgeholt“ | Steht der Grund dabei („Holder Rewards“-Coin, anderer Creator …). Bei „anderer Creator“: Menü 1 und den Schlüssel der richtigen Wallet eingeben |

## Wichtig

- `.env` und den Ordner `wallet/` **niemandem geben** und nirgends hochladen. Niemand vom Support fragt danach. Dort liegt jetzt auch der Schlüssel deiner Creator-Wallet.
- Bot nie gleichzeitig auf zwei Rechnern live laufen lassen.
- **Rechtliches:** Wenn Holder einen Anteil an Einnahmen bekommen, kann der Token in der EU als Wertpapier oder Krypto-Asset unter MiCA gelten (BaFin). Dazu kommen Steuern. Lass das vor dem Start prüfen.
- Ohne echtes Geld ausprobieren: Menü **9** (Demo) oder der Devnet-Test in der [README](README.md).
