#!/usr/bin/env bash
# Copia i dump GAIA sul NAS via SMB e lascia sul server solo il piu recente.
# Un file locale viene rimosso solo dopo aver riletto la copia dal NAS e
# confrontato il suo SHA-256. Default: dry-run.
set -Eeuo pipefail
umask 077

usage() {
  cat <<'USAGE'
Uso: move-gaia-backups-to-nas.sh [--apply] [--storico FILE]...

  --apply         Esegue copie e rimozioni. Senza, mostra soltanto il piano.
  --storico FILE  Sposta anche questo dump in "storici" sul NAS. Ripetibile.
                  I dump storici non vengono mai eliminati dal NAS.

Variabili: SOURCE_DIR, NAS_SHARE, NAS_DIR, NAS_CREDENTIALS, NAS_KEEP_COUNT,
MAX_AGE_HOURS, SMB_PROTECTION.
USAGE
}

SOURCE_DIR="${SOURCE_DIR:-/mnt/gaia-backup/gaia/daily-db}"
NAS_SHARE="${NAS_SHARE:-//192.168.1.2/Settore Catasto}"
NAS_DIR="${NAS_DIR:-CED - SIT/GAIA/Backup}"
NAS_CREDENTIALS="${NAS_CREDENTIALS:-$HOME/.config/gaia-backup/nas-smb.credentials}"
NAS_KEEP_COUNT="${NAS_KEEP_COUNT:-14}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
SMB_PROTECTION="${SMB_PROTECTION:-encrypt}"
APPLY=no
STORICI=()

log() { printf '%s %s\n' "$(date -Is)" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }

while (( $# )); do
  case "$1" in
    --apply) APPLY=yes; shift ;;
    --storico) STORICI+=("${2:?--storico richiede un file}"); shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "Opzione sconosciuta: $1" ;;
  esac
done

[[ "$NAS_KEEP_COUNT" =~ ^[1-9][0-9]*$ ]] || fail 'NAS_KEEP_COUNT deve essere almeno 1'
[[ -d "$SOURCE_DIR" ]] || fail "Cartella dei backup assente: $SOURCE_DIR"

# I nomi contengono il timestamp UTC: l'ordine alfabetico e quello cronologico.
mapfile -t dumps < <(find "$SOURCE_DIR" -maxdepth 1 -type f -printf '%f\n' \
  | grep -E '^gaia-nightly-[0-9]{8}T[0-9]{6}Z\.dump$' | sort)
(( ${#dumps[@]} )) || fail "Nessun dump notturno in $SOURCE_DIR"
latest="${dumps[-1]}"

for file in "${STORICI[@]}"; do
  [[ -f "$file" && ! -L "$file" ]] || fail "Dump storico non valido: $file"
  [[ "$(realpath "$file")" =~ ^[A-Za-z0-9._/-]+\.dump$ ]] || fail "Nome non ammesso: $file"
  [[ ! "$(realpath "$file")" -ef "$SOURCE_DIR/$latest" ]] || fail 'Il dump piu recente resta sul server'
done

if [[ "$APPLY" != yes ]]; then
  for name in "${dumps[@]}"; do
    if [[ "$name" == "$latest" ]]; then
      log "DRY-RUN copia sul NAS e mantieni sul server: $name"
    else
      log "DRY-RUN sposta sul NAS: $name"
    fi
  done
  for file in "${STORICI[@]}"; do log "DRY-RUN sposta in storici: $file"; done
  exit 0
fi

command -v smbclient >/dev/null || fail 'smbclient non installato'
[[ -f "$NAS_CREDENTIALS" ]] || fail "Credenziali NAS assenti: $NAS_CREDENTIALS"
[[ "$(stat -c %a "$NAS_CREDENTIALS")" == 600 ]] || fail 'Le credenziali NAS devono avere permessi 600'
exec 9>"$SOURCE_DIR/.move-to-nas.lock"
flock -n 9 || fail 'Un altro trasferimento e in corso'

nas() { # nas CARTELLA COMANDI
  smbclient "$NAS_SHARE" -A "$NAS_CREDENTIALS" -m SMB3 -E -d 0 -t 600 \
    --client-protection="$SMB_PROTECTION" -D "$1" -c "$2" 9>&-
}

nas_names() { # stampa i nomi dei file regolari presenti in una cartella
  local listing
  listing="$(nas "$1" 'recurse OFF; ls' 2>&1)" || { printf '%s\n' "$listing" >&2; return 1; }
  awk '$1 ~ /\.(dump|sha256|partial)$/ {print $1}' <<<"$listing"
}

nas_hash() { nas "$1" "get \"$2\" -" 2>/dev/null | sha256sum | cut -d ' ' -f 1; }

publish() { # publish FILE CARTELLA_NAS [NOME]: copia verificata, senza sovrascrivere
  local file="$1" dir="$2" name expected actual names sidecar
  name="${3:-$(basename "$file")}"
  if [[ -f "$file.sha256" ]]; then
    read -r expected _ < "$file.sha256" || return 1
  else
    expected="$(sha256sum "$file" | cut -d ' ' -f 1)" || return 1
  fi
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || { log "ERROR: checksum illeggibile: $name" >&2; return 1; }
  names="$(nas_names "$dir")" || return 1
  if ! grep -Fxq -- "$name" <<<"$names"; then
    nas "$dir" "put \"$file\" \"$name.partial\"" >/dev/null 2>&1 || { log "ERROR: copia fallita: $name" >&2; return 1; }
    actual="$(nas_hash "$dir" "$name.partial")" || actual=illeggibile
    [[ "$actual" == "$expected" ]] || { log "ERROR: checksum diverso sul NAS: $name" >&2; return 1; }
    nas "$dir" "rename \"$name.partial\" \"$name\"" >/dev/null || return 1
    names="$(nas_names "$dir")" || return 1
    grep -Fxq -- "$name" <<<"$names" || { log "ERROR: pubblicazione fallita: $name" >&2; return 1; }
  else
    actual="$(nas_hash "$dir" "$name")" || actual=illeggibile
    [[ "$actual" == "$expected" ]] || { log "ERROR: sul NAS esiste un file diverso: $name" >&2; return 1; }
  fi
  sidecar="$(mktemp)" || return 1
  printf '%s  %s\n' "$expected" "$name" > "$sidecar"
  nas "$dir" "put \"$sidecar\" \"$name.sha256\"" >/dev/null 2>&1 || { rm -f -- "$sidecar"; return 1; }
  rm -f -- "$sidecar"
  log "VERIFIED $name"
}

nas "$NAS_DIR" 'ls' >/dev/null 2>&1 || fail "Cartella NAS non raggiungibile: $NAS_DIR"
for sub in daily-db storici; do
  nas "$NAS_DIR/$sub" 'ls' >/dev/null 2>&1 || nas "$NAS_DIR" "mkdir \"$sub\"" >/dev/null \
    || fail "Impossibile creare $sub sul NAS"
done

errors=0
# Prima il piu recente: e quello che conta di piu avere fuori dal server.
for (( i=${#dumps[@]}-1; i>=0; i-- )); do
  name="${dumps[i]}"
  if ! publish "$SOURCE_DIR/$name" "$NAS_DIR/daily-db"; then
    errors=$((errors + 1))
  elif [[ "$name" != "$latest" ]]; then
    rm -f -- "$SOURCE_DIR/$name" "$SOURCE_DIR/$name.sha256"
    log "REMOVED dal server: $name"
  fi
done
for file in "${STORICI[@]}"; do
  # La cartella di origine distingue dump omonimi, ad esempio database.dump.
  if publish "$file" "$NAS_DIR/storici" "$(basename "$(dirname "$(realpath "$file")")")__$(basename "$file")"; then
    rm -f -- "$file"
    log "REMOVED dal server: $file"
  else
    errors=$((errors + 1))
  fi
done
(( errors == 0 )) || fail "$errors dump non trasferiti: i relativi file restano sul server, retention NAS non eseguita"

names="$(nas_names "$NAS_DIR/daily-db")" || fail 'Elenco NAS non leggibile'
mapfile -t expired < <(grep -E '^gaia-nightly-[0-9]{8}T[0-9]{6}Z\.dump$' <<<"$names" | sort | head -n "-$NAS_KEEP_COUNT")
for name in "${expired[@]}"; do
  nas "$NAS_DIR/daily-db" "del \"$name\"; del \"$name.sha256\"" >/dev/null || fail "Retention NAS fallita: $name"
  log "RETENTION rimosso dal NAS: $name"
done

age_hours=$(( ($(date +%s) - $(stat -c %Y "$SOURCE_DIR/$latest")) / 3600 ))
(( age_hours <= MAX_AGE_HOURS )) || fail "Ultimo backup vecchio di $age_hours ore: $latest"
log "SUCCESS sul server resta $latest"
