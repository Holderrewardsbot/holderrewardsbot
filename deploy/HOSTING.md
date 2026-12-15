# Online stellen

Der Bot muss rund um die Uhr laufen, und die Webseite soll für alle erreichbar sein.

| Weg | Kosten | Aufwand | Webseite öffentlich |
|---|---|---|---|
| **0. Render (Gratis)** | 0 € | gering, alles im Browser | ja: `dein-name.onrender.com` |
| A. Railway (Cloud) | ca. 5 $/Monat | gering, alles im Browser | ja, mit eigener Adresse |
| B. Eigener Server (VPS) | ab ca. 4 €/Monat | mittel, Befehle kopieren | ja, mit eigener Domain |
| C. Eigener Windows-PC | 0 € | gering | nur mit Tunnel, PC muss immer an sein |

Vorher immer: **Einrichtung auf deinem PC fertig machen** (START.bat → 1, 2, 3) und prüfen, dass alles passt.

---

## 0. Render, kostenlos

Gratis-Adresse `<name>.onrender.com`, keine Kreditkarte. Zwei Einschränkungen des Gratis-Tarifs, die der Bot selbst ausgleicht:

- **Schlafmodus nach 15 Min ohne Besucher:** Der Bot ruft sich alle 10 Min selbst auf (Render setzt `RENDER_EXTERNAL_URL` automatisch) und bleibt so wach. 750 Gratis-Stunden im Monat reichen für einen Dienst rund um die Uhr.
- **Festplatte wird bei jedem Neustart gelöscht:** Jede Auszahlung trägt eine Notiz („Holder Rewards R12 …“). Nach einem Neustart liest der Bot daraus Verlauf, Summen und „bisher erhalten“ je Wallet zurück. Nur angesparte Kleinstbeträge (unter der Mindestauszahlung) gehen dabei nicht verloren, sondern bleiben in der Wallet und werden in der nächsten Runde neu an alle verteilt.

Schritte:

1. Code in ein GitHub-Repository hochladen (ohne `.env`, `wallet/`, `devnet/`, `data*/`, `node_modules/`). Öffentlich geht auch: Der Code enthält keine Geheimnisse.
2. **render.com** → *New* → *Web Service* → *Public Git Repository* → Adresse des Repositorys.
3. Einstellungen: Name = gewünschte Adresse · Region *Frankfurt* · Build Command `npm ci --omit=dev` · Start Command `npm start` · Instance Type **Free** (Render wählt sonst 7 $/Monat vor) · *Advanced → Health Check Path* `/api/health`.
4. **Environment Variables → Add from .env:** Auf deinem PC START.bat → **H** → `ZEIGEN`. Alles kopieren und einfügen. Enthält Schlüssel und RPC-Key: nur dort einfügen.
   Noch kein Token? Dann reicht `SOLANA_CLUSTER=mainnet-beta`: Die Seite läuft im **Vorstart-Modus** (nur Webseite, kein Schlüssel nötig).
5. *Deploy Web Service*. Nach 2–3 Minuten ist die Seite unter `https://<name>.onrender.com` erreichbar. Unter *Logs* siehst du den Bot.

Einstellungen ändern (z. B. vom Vorstart auf deinen Token): auf dem PC START.bat → 1, dann → H, und bei Render unter *Environment* → *Edit* die alten Zeilen löschen und die neuen per *Add from .env* einfügen. Render startet danach automatisch neu.
Code-Änderungen auf GitHub holt Render bei einem öffentlichen Repository nicht von selbst: *Manual Deploy → Deploy latest commit*.
Lass nur so viel SOL in der Auszahl-Wallet, wie verteilt werden soll: Der Schlüssel liegt bei einem fremden Anbieter.

---

## A. Railway

1. Konto auf **railway.com** anlegen (Hobby-Plan).
2. Projekt hochladen, eine der beiden Varianten:
   - **Mit GitHub:** Projektordner in ein **privates** GitHub-Repository hochladen. `.env`, `wallet/` und `devnet/` werden durch `.gitignore` automatisch NICHT hochgeladen. In Railway: *New Project → Deploy from GitHub repo*.
   - **Ohne GitHub:** Railway-CLI installieren und im Projektordner `railway up` ausführen.
3. **Variablen eintragen:** Auf deinem PC `npm run cloud:env` ausführen und die Ausgabe kopieren. In Railway: Service → *Variables* → *Raw Editor* → einfügen → speichern.
4. **Speicher anlegen:** Service → *Volumes* (bzw. Rechtsklick → *Attach Volume*) → Mount-Pfad `/data`. Dort speichert der Bot, wer schon was bekommen hat.
5. **Adresse:** Service → *Settings → Networking → Generate Domain*. Das ist die Adresse deiner Webseite. Eine eigene Domain geht dort auch (*Custom Domain*).
6. Start-Befehl ist automatisch `npm start`. In den *Logs* siehst du, was der Bot macht.

Wichtig: Bot nicht gleichzeitig auf dem PC und bei Railway live laufen lassen. Dann würden zwei Bots dieselbe Wallet benutzen.

---

## B. Eigener Server (Ubuntu 22.04/24.04)

Du brauchst einen VPS, zum Beispiel bei Hetzner, Netcup oder DigitalOcean, und optional eine Domain, deren A-Record auf die Server-IP zeigt.

1. Projektordner auf den Server kopieren, **inklusive** `.env` und `wallet/`, z. B. mit WinSCP nach `/opt/holder-rewards`.
2. Per SSH als root:
   ```bash
   cd /opt/holder-rewards
   bash deploy/install-ubuntu.sh deine-domain.de
   ```
   Ohne Domain den Namen einfach weglassen. Dann ist die Webseite unter `http://SERVER-IP` erreichbar.
3. Danach:
   - Status: `systemctl status holder-rewards`
   - Live-Log: `journalctl -u holder-rewards -f`
   - Neustart nach Änderungen an `.env`: `systemctl restart holder-rewards`

Das Skript installiert Node.js 22, richtet den Bot als Dienst ein (startet automatisch nach einem Neustart) und Caddy als Webserver mit automatischem HTTPS.

---

## C. Eigener Windows-PC

- **Starten:** START.bat → 4. Das Fenster muss offen bleiben, der PC darf nicht in den Ruhezustand gehen (Energieoptionen → „Nie“).
- **Automatisch beim Anmelden starten:** `Win+R` → `shell:startup` → dort eine Verknüpfung auf `deploy\autostart-windows.bat` anlegen.
- **Webseite öffentlich machen:** Am einfachsten mit einem Cloudflare-Tunnel (kostenlos). `cloudflared` installieren und dann `cloudflared tunnel --url http://localhost:3000` ausführen. Du bekommst eine öffentliche Adresse. Für eine feste Adresse brauchst du ein Cloudflare-Konto mit eigener Domain.

---

## Egal welcher Weg

- **Auszahl-Wallet auffüllen:** Mit Creator-Schlüssel (Menü 1, Schritt 5) holt der Bot die pump.fun-Creator-Fees jede Runde selbst ab. Menü H gibt dafür zusätzlich `CREATOR_WALLET_SECRET` für den Hoster aus. Ohne Schlüssel: auf pump.fun abholen und an die Auszahl-Wallet schicken.
- **Backup:** den Ordner `wallet/` sicher aufbewahren (USB-Stick, Passwort-Manager). Ohne `reward-wallet.json` ist das Guthaben verloren.
- **Projekt beenden:** Bot stoppen, dann START.bat → 7 (SOL abziehen).
