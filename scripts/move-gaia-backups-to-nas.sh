#!/usr/bin/env bash
# Retention dei dump GAIA su tre livelli. Default: dry-run.
#   SSD interno (LATEST_DIR): l'ultimo dump.
#   Disco di backup (SOURCE_DIR): gli ultimi LOCAL_KEEP_COUNT dump.
#   NAS: ogni dump appena creato; restano gli ultimi NAS_DAILY_COUNT, poi uno
#   per settimana fino a NAS_MAX_DAYS giorni.
# Un dump lascia il disco di backup solo dopo aver riletto la copia dal NAS e
# confrontato lo SHA-256. Se l'ultimo backup e vecchio non si elimina nulla.
#
# Copia anche gli originali del modulo Posta, che non sono nel dump: ogni sera un
# archivio tar con i soli file nuovi (sono immutabili), in "posta" sul NAS, senza
# retention. Per il ripristino si estraggono tutti i tar nella stessa cartella.
set -Eeuo pipefail
umask 077

usage() {
  cat <<'USAGE'
Uso: move-gaia-backups-to-nas.sh [--apply] [--storico FILE]...

  --apply         Esegue copie e rimozioni. Senza, mostra soltanto il piano.
  --storico FILE  Sposta anche questo dump in "storici" sul NAS. Ripetibile.
                  I dump storici non vengono mai eliminati dal NAS.

Variabili: SOURCE_DIR, LATEST_DIR, LOCAL_KEEP_COUNT, NAS_SHARE, NAS_DIR,
NAS_CREDENTIALS, NAS_DAILY_COUNT, NAS_MAX_DAYS, MAX_AGE_HOURS, SMB_PROTECTION,
POSTA_CONTAINER, POSTA_PATH, POSTA_DIR, POSTA_BATCH_BYTES.
USAGE
}

SOURCE_DIR="${SOURCE_DIR:-/mnt/gaia-backup/gaia/daily-db}"
NAS_SHARE="${NAS_SHARE:-//192.168.1.98/GAIA}"
NAS_DIR="${NAS_DIR:-backup}"
NAS_CREDENTIALS="${NAS_CREDENTIALS:-$HOME/.config/gaia-backup/nas-qts-smb.credentials}"
LATEST_DIR="${LATEST_DIR:-/mnt/gaia-archive/gaia/latest-db}"
LOCAL_KEEP_COUNT="${LOCAL_KEEP_COUNT:-14}"
NAS_DAILY_COUNT="${NAS_DAILY_COUNT:-14}"
NAS_MAX_DAYS="${NAS_MAX_DAYS:-30}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
SMB_PROTECTION="${SMB_PROTECTION:-encrypt}"
POSTA_CONTAINER="${POSTA_CONTAINER:-gaia-backend}"
POSTA_PATH="${POSTA_PATH:-/data/posta}"
# Elenchi dei file gia copiati e tar temporanei. Ogni tar resta sotto il limite,
# per non togliere al dump notturno lo spazio sul disco di backup.
POSTA_DIR="${POSTA_DIR:-/mnt/gaia-backup/gaia/posta-nas}"
POSTA_BATCH_BYTES="${POSTA_BATCH_BYTES:-5368709120}"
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

for value in "$LOCAL_KEEP_COUNT" "$NAS_DAILY_COUNT" "$NAS_MAX_DAYS"; do
  [[ "$value" =~ ^[1-9][0-9]*$ ]] || fail 'I valori di retention devono essere almeno 1'
done
[[ -d "$SOURCE_DIR" ]] || fail "Cartella dei backup assente: $SOURCE_DIR"

# I nomi contengono il timestamp UTC: l'ordine alfabetico e quello cronologico.
mapfile -t dumps < <(find "$SOURCE_DIR" -maxdepth 1 -type f -printf '%f\n' \
  | grep -E '^gaia-nightly-[0-9]{8}T[0-9]{6}Z\.dump$' | sort)
(( ${#dumps[@]} )) || fail "Nessun dump notturno in $SOURCE_DIR"
latest="${dumps[-1]}"
mapfile -t expired_local < <(printf '%s\n' "${dumps[@]}" | head -n "-$LOCAL_KEEP_COUNT")

for file in "${STORICI[@]}"; do
  [[ -f "$file" && ! -L "$file" ]] || fail "Dump storico non valido: $file"
  [[ "$(realpath "$file")" =~ ^[A-Za-z0-9._/-]+\.dump$ ]] || fail "Nome non ammesso: $file"
  [[ ! "$(realpath "$file")" -ef "$SOURCE_DIR/$latest" ]] || fail 'Il dump piu recente resta sul server'
done

posta_files() { # stampa "byte<TAB>percorso" degli originali, in ordine di percorso
  # Senza il volume montato la cartella sembrerebbe vuota: e un errore.
  docker exec "$POSTA_CONTAINER" mountpoint -q "$POSTA_PATH" 9>&- || return 1
  docker exec "$POSTA_CONTAINER" find "$POSTA_PATH" -type f -name '*.eml.gz' -printf '%s\t%P\n' 9>&- \
    | LC_ALL=C sort -t $'\t' -k 2
}

if [[ "$APPLY" != yes ]]; then
  for name in "${dumps[@]}"; do
    [[ -f "$SOURCE_DIR/$name.nas-ok" ]] || log "DRY-RUN copia sul NAS: $name"
  done
  for name in "${expired_local[@]}"; do log "DRY-RUN togli dal disco di backup: $name"; done
  log "DRY-RUN ultimo backup in $LATEST_DIR: $latest"
  for file in "${STORICI[@]}"; do log "DRY-RUN sposta in storici: $file"; done
  posta_total="$(posta_files | wc -l)" || fail "Archivio Posta non leggibile in $POSTA_CONTAINER"
  log "DRY-RUN originali della Posta presenti: $posta_total (si copiano solo i nuovi)"
  exit 0
fi

[[ -d "$LATEST_DIR" ]] || fail "Cartella dell'ultimo backup assente: $LATEST_DIR"
[[ "$(findmnt -no TARGET -T "$LATEST_DIR")" != / ]] || fail "$LATEST_DIR e sul disco di sistema"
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
  awk '$1 ~ /\.(dump|tar|sha256|partial)$/ {print $1}' <<<"$listing"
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

copy_posta() { # copia sul NAS gli originali della Posta non ancora salvati
  local work on_nas list name stamp part=0 count=0
  mkdir -p -- "$POSTA_DIR" || return 1
  rm -f -- "$POSTA_DIR"/posta-*.tar "$POSTA_DIR"/posta-*.tar.sha256 "$POSTA_DIR"/posta-*.list.partial
  work="$(mktemp -d "$POSTA_DIR/.lavoro.XXXXXX")" || return 1
  # shellcheck disable=SC2064
  trap "rm -rf -- '$work'" EXIT
  posta_files > "$work/all" || { log "ERROR: archivio Posta non leggibile in $POSTA_CONTAINER" >&2; return 1; }
  on_nas="$(nas_names "$NAS_DIR/posta")" || return 1
  # Vale solo l'elenco di un tar ancora presente sul NAS: se sparisce si ricopia.
  for list in "$POSTA_DIR"/posta-*.list; do
    [[ -f "$list" ]] || continue
    name="$(basename "$list" .list).tar"
    if grep -Fxq -- "$name" <<<"$on_nas"; then cat -- "$list"; else log "ATTENZIONE: $name assente dal NAS, si ricopia" >&2; fi
  done > "$work/saved" || return 1
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  awk -F '\t' -v max="$POSTA_BATCH_BYTES" -v out="$work/new" '
    FILENAME == ARGV[1] { saved[$1] = 1; next }
    $2 in saved { next }
    { if (part == 0 || (size > 0 && size + $1 > max)) { part++; size = 0 }
      size += $1; printf "%s\n", $2 > sprintf("%s-%04d", out, part) }
  ' "$work/saved" "$work/all" || return 1
  for list in "$work"/new-*; do
    [[ -f "$list" ]] || continue
    part=$((part + 1))
    name="$(printf 'posta-%s-%04d' "$stamp" "$part")"
    docker exec -i "$POSTA_CONTAINER" tar -C "$POSTA_PATH" -cf - -T - < "$list" > "$POSTA_DIR/$name.tar" 9>&- \
      || { log "ERROR: archivio Posta non creato: $name" >&2; return 1; }
    tar -tf "$POSTA_DIR/$name.tar" | cmp -s - "$list" || { log "ERROR: archivio Posta incompleto: $name" >&2; return 1; }
    publish "$POSTA_DIR/$name.tar" "$NAS_DIR/posta" || return 1
    cp -- "$list" "$POSTA_DIR/$name.list.partial" || return 1
    mv -- "$POSTA_DIR/$name.list.partial" "$POSTA_DIR/$name.list" || return 1
    rm -f -- "$POSTA_DIR/$name.tar"
    count=$((count + $(wc -l < "$list")))
  done
  printf '%s\n' "$(wc -l < "$work/all")" > "$POSTA_DIR/ultimo-ok" || return 1
  log "POSTA copiati $count originali nuovi, $(cat "$POSTA_DIR/ultimo-ok") presenti in GAIA"
}

nas "$NAS_DIR" 'ls' >/dev/null 2>&1 || fail "Cartella NAS non raggiungibile: $NAS_DIR"
for sub in daily-db storici posta; do
  nas "$NAS_DIR/$sub" 'ls' >/dev/null 2>&1 || nas "$NAS_DIR" "mkdir \"$sub\"" >/dev/null \
    || fail "Impossibile creare $sub sul NAS"
done

errors=0
# Il marker .nas-ok evita di rileggere ogni notte i dump gia verificati.
# Prima il piu recente: e quello che conta di piu avere fuori dal server.
on_nas="$(nas_names "$NAS_DIR/daily-db")" || fail 'Elenco NAS non leggibile'
for (( i=${#dumps[@]}-1; i>=0; i-- )); do
  name="${dumps[i]}"
  if [[ -f "$SOURCE_DIR/$name.nas-ok" ]] && grep -Fxq -- "$name" <<<"$on_nas"; then continue; fi
  if publish "$SOURCE_DIR/$name" "$NAS_DIR/daily-db"; then
    touch "$SOURCE_DIR/$name.nas-ok"
  else
    rm -f -- "$SOURCE_DIR/$name.nas-ok"
    errors=$((errors + 1))
  fi
done

# La copia precedente esce prima: il dump e gia sul disco di backup e sul NAS.
if [[ ! -f "$LATEST_DIR/$latest" && -f "$SOURCE_DIR/$latest.nas-ok" ]]; then
  find "$LATEST_DIR" -maxdepth 1 -type f -name 'gaia-nightly-*' -delete
  if cp -- "$SOURCE_DIR/$latest" "$LATEST_DIR/$latest.partial" \
    && read -r expected _ < "$SOURCE_DIR/$latest.sha256" \
    && [[ "$(sha256sum "$LATEST_DIR/$latest.partial" | cut -d ' ' -f 1)" == "$expected" ]]; then
    cp -- "$SOURCE_DIR/$latest.sha256" "$LATEST_DIR/"
    mv -- "$LATEST_DIR/$latest.partial" "$LATEST_DIR/$latest"
    log "LATEST $LATEST_DIR/$latest"
  else
    rm -f -- "$LATEST_DIR/$latest.partial"
    log "ERROR: copia sul disco interno fallita: $latest" >&2
    errors=$((errors + 1))
  fi
fi

for file in "${STORICI[@]}"; do
  # La cartella di origine distingue dump omonimi, ad esempio database.dump.
  if publish "$file" "$NAS_DIR/storici" "$(basename "$(dirname "$(realpath "$file")")")__$(basename "$file")"; then
    rm -f -- "$file"
    log "REMOVED dal server: $file"
  else
    errors=$((errors + 1))
  fi
done
# Un problema con la Posta non ferma la retention dei dump, ma lo script esce in errore.
posta_failed=no
copy_posta || posta_failed=yes

(( errors == 0 )) || fail "$errors operazioni non riuscite: nessuna retention eseguita"

age_hours=$(( ($(date +%s) - $(stat -c %Y "$SOURCE_DIR/$latest")) / 3600 ))
(( age_hours <= MAX_AGE_HOURS )) || fail "Ultimo backup vecchio di $age_hours ore, nessuna retention eseguita: $latest"

for name in "${expired_local[@]}"; do
  publish "$SOURCE_DIR/$name" "$NAS_DIR/daily-db" || fail "Copia NAS non verificata, dump mantenuto: $name"
  rm -f -- "$SOURCE_DIR/$name" "$SOURCE_DIR/$name.sha256" "$SOURCE_DIR/$name.nas-ok"
  log "REMOVED dal disco di backup: $name"
done

dump_day() { date -u -d "${1:13:8}" "$2"; }
names="$(nas_names "$NAS_DIR/daily-db")" || fail 'Elenco NAS non leggibile'
mapfile -t older < <(grep -E '^gaia-nightly-[0-9]{8}T[0-9]{6}Z\.dump$' <<<"$names" | sort | head -n "-$NAS_DAILY_COUNT" | tac)
latest_day="$(dump_day "$latest" +%s)"
kept_week=''
for name in "${older[@]}"; do
  week="$(dump_day "$name" +%G-%V)"
  age_days=$(( (latest_day - $(dump_day "$name" +%s)) / 86400 ))
  if (( age_days <= NAS_MAX_DAYS )) && [[ "$week" != "$kept_week" ]]; then
    kept_week="$week"
    continue
  fi
  nas "$NAS_DIR/daily-db" "del \"$name\"; del \"$name.sha256\"" >/dev/null || fail "Retention NAS fallita: $name"
  log "RETENTION rimosso dal NAS: $name"
done
[[ "$posta_failed" == no ]] || fail "Copia della Posta non riuscita; dump a posto: $latest"
log "SUCCESS ultimo backup $latest"
