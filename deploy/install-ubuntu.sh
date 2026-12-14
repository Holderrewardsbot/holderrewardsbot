#!/usr/bin/env bash
# Richtet Holder Rewards auf einem frischen Ubuntu-Server (22.04/24.04) ein.
# Aufruf als root im Projektordner:   bash deploy/install-ubuntu.sh [deine-domain.de]
set -euo pipefail

DOMAIN="${1:-}"
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_USER="holder"

if [ "$(id -u)" -ne 0 ]; then echo "Bitte als root ausführen (sudo -i)."; exit 1; fi
if [ ! -f "$APP_DIR/.env" ]; then echo "Keine .env gefunden. Erst auf dem PC einrichten und mitkopieren."; exit 1; fi

echo "== Node.js 22 installieren =="
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  apt-get update
  apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "== Benutzer und Rechte =="
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
cd "$APP_DIR"
npm ci --omit=dev --no-fund --no-audit || npm install --omit=dev --no-fund --no-audit
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"
chmod 600 "$APP_DIR/.env"
[ -d "$APP_DIR/wallet" ] && chmod 700 "$APP_DIR/wallet" && chmod 600 "$APP_DIR"/wallet/*.json || true

echo "== Dienst einrichten =="
sed -e "s#__APP_DIR__#$APP_DIR#g" -e "s#__APP_USER__#$APP_USER#g" \
  "$APP_DIR/deploy/holder-rewards.service" > /etc/systemd/system/holder-rewards.service
systemctl daemon-reload
systemctl enable --now holder-rewards
sleep 3
systemctl --no-pager status holder-rewards | head -n 12 || true

echo "== Webserver (Caddy) =="
apt-get install -y caddy
PORT="$(grep -E '^PORT=' "$APP_DIR/.env" | cut -d= -f2 || true)"
PORT="${PORT:-3000}"
SITE="${DOMAIN:-:80}"
cat > /etc/caddy/Caddyfile <<EOF
$SITE {
    encode gzip
    reverse_proxy 127.0.0.1:$PORT
}
EOF
systemctl reload caddy || systemctl restart caddy

echo
echo "Fertig."
if [ -n "$DOMAIN" ]; then echo "Webseite: https://$DOMAIN  (HTTPS-Zertifikat kommt automatisch, kann 1 Minute dauern)"; else echo "Webseite: http://$(hostname -I | awk '{print $1}')"; fi
echo "Log ansehen: journalctl -u holder-rewards -f"
