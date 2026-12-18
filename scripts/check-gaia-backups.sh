#!/usr/bin/env bash
# Controlla i backup GAIA e avvisa per email se c'e un problema.
# Il lunedi scrive comunque, cosi il silenzio segnala un controllo fermo.
# L'invio usa il servizio email del container gaia-backend.
#   --dry-run  stampa il messaggio senza inviarlo
#   --test     invia sempre, indicando che e una prova
set -Eeuo pipefail

SOURCE_DIR="${SOURCE_DIR:-/mnt/gaia-backup/gaia/daily-db}"
LATEST_DIR="${LATEST_DIR:-/mnt/gaia-archive/gaia/latest-db}"
POSTA_OK="${POSTA_OK:-/mnt/gaia-backup/gaia/posta-nas/ultimo-ok}"
ALERT_EMAIL="${ALERT_EMAIL:?Impostare ALERT_EMAIL}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
# Percorso:GiB minimi. Il backup notturno ne richiede 64 sul proprio disco.
DISKS="${DISKS:-/:30 /mnt/gaia-archive:30 /mnt/gaia-backup:64}"
mode="${1:-}"
[[ "$mode" =~ ^(|--dry-run|--test)$ ]] || { echo "Opzione sconosciuta: $mode" >&2; exit 2; }

problems=()
info=()
latest="$(find "$SOURCE_DIR" -maxdepth 1 -type f -name 'gaia-nightly-*.dump' -printf '%f\n' 2>/dev/null | sort | tail -n 1 || true)"
if [[ -z "$latest" ]]; then
  problems+=("Nessun backup trovato in $SOURCE_DIR")
else
  age=$(( ($(date +%s) - $(stat -c %Y "$SOURCE_DIR/$latest")) / 3600 ))
  info+=("Ultimo backup: $latest ($age ore fa)")
  (( age <= MAX_AGE_HOURS )) || problems+=("L'ultimo backup ha $age ore")
  [[ -f "$SOURCE_DIR/$latest.nas-ok" ]] || problems+=("Copia sul NAS non verificata: $latest")
  [[ -f "$LATEST_DIR/$latest" ]] || problems+=("Copia sull'SSD assente: $latest")
fi
if [[ ! -f "$POSTA_OK" ]]; then
  problems+=("Nessuna copia sul NAS delle email della Posta")
else
  age=$(( ($(date +%s) - $(stat -c %Y "$POSTA_OK")) / 3600 ))
  info+=("Email della Posta sul NAS: $(cat "$POSTA_OK") ($age ore fa)")
  # La copia parte alle 19: oltre 12 ore vuol dire che quella di stasera manca.
  (( age <= 12 )) || problems+=("La copia delle email della Posta ha $age ore")
fi
for disk in $DISKS; do
  path="${disk%:*}"
  if [[ "$path" != / ]] && ! mountpoint -q "$path"; then
    problems+=("Disco non montato: $path")
    continue
  fi
  free=$(( $(df -B1 --output=avail "$path" | tail -n 1) / 1073741824 ))
  info+=("Spazio libero su $path: $free GB")
  (( free >= ${disk##*:} )) || problems+=("Spazio insufficiente su $path: $free GB, minimo ${disk##*:}")
done

if (( ${#problems[@]} )); then subject="[GAIA] PROBLEMA con i backup"; else subject="[GAIA] Backup OK"; fi
[[ "$mode" != --test ]] || subject="[PROVA] $subject"
body="$(
  if (( ${#problems[@]} )); then printf 'Problemi:\n'; printf -- '- %s\n' "${problems[@]}"; printf '\n'; fi
  printf 'Stato:\n'; printf -- '- %s\n' "${info[@]}"
  printf '\nLog sul server CED: /home/ced/logs/\n'
)"
printf '%s %s\n%s\n' "$(date -Is)" "$subject" "$body"
[[ "$mode" != --dry-run ]] || exit 0
if (( ${#problems[@]} == 0 )) && [[ "$mode" != --test && "$(date +%u)" != 1 ]]; then exit 0; fi

timeout 90 docker exec -i gaia-backend python -c '
import sys
from app.services.email import send_email
send_email(to_email=sys.argv[1], subject=sys.argv[2], text_body=sys.stdin.read())
' "$ALERT_EMAIL" "$subject" <<<"$body" || { echo "$(date -Is) ERROR: email non inviata" >&2; exit 1; }
echo "$(date -Is) Email inviata"
