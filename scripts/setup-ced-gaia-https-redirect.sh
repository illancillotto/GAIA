#!/usr/bin/env bash
# Porta il sito http://gaia.lan su HTTPS, sull'Nginx host del CED.
#
#   sudo bash setup-ced-gaia-https-redirect.sh           attiva
#   sudo bash setup-ced-gaia-https-redirect.sh --undo    ripristina il file precedente
#
# Restano in HTTP, di proposito:
#   /api/                 connector e webhook GaTe Mobile (un redirect ferma la sync)
#   /tiles/               consumatori GIS non browser
#   /gaia-ca/             pacchetti per chi deve ancora installare il certificato CBO
# Il redirect e 302 e senza HSTS: i browser non lo memorizzano e --undo basta.
set -euo pipefail

SITE="${GAIA_NGINX_SITE:-/etc/nginx/sites-available/gaia.lan}"
BACKUP="${GAIA_NGINX_BACKUP:-/etc/nginx/gaia.lan.pre-https-redirect}"
MARKER="# gaia-https-redirect"

[[ $EUID -eq 0 ]] || { echo "Serve sudo." >&2; exit 1; }
[[ -f "$SITE" ]] || { echo "Manca $SITE" >&2; exit 1; }

reload() { nginx -t && nginx -s reload; }

if [[ "${1:-}" == "--undo" ]]; then
  [[ -f "$BACKUP" ]] || { echo "Nessuna copia da ripristinare." >&2; exit 1; }
  cat "$BACKUP" > "$SITE"
  reload
  rm "$BACKUP"
  echo "Ripristinato: http://gaia.lan risponde di nuovo in HTTP."
  exit 0
fi

if grep -qF "$MARKER" "$SITE"; then
  echo "Redirect gia attivo."
  exit 0
fi
[[ "$(grep -cE '^[[:space:]]*location / \{' "$SITE")" == 1 ]] || {
  echo "Configurazione inattesa in $SITE: nessuna modifica." >&2
  exit 1
}

cp -p "$SITE" "$BACKUP"
candidate="$(mktemp)"
trap 'rm -f "$candidate"' EXIT
awk -v marker="$MARKER" '
  /^[[:space:]]*location \/ \{/ {
    print "    " marker
    print "    location / {"
    print "        return 302 https://gaia.lan$request_uri;"
    print "    }"
    print ""
    print "    location ~ ^/(api|tiles|gaia-ca)/ {"
    next
  }
  { print }
' "$SITE" > "$candidate"
cat "$candidate" > "$SITE"

if ! reload; then
  cat "$BACKUP" > "$SITE"
  rm "$BACKUP"
  echo "Configurazione rifiutata da nginx: ripristinata quella precedente." >&2
  exit 1
fi
echo "Attivo. Copia precedente: $BACKUP"
