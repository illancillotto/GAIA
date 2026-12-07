#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

mount_root=/mnt/gaia-backup
backup_root="$mount_root/gaia"
output_dir="$backup_root/daily-db"
expected_uuid=02329d76-e7fa-437d-883d-ca2eed44fbb7
mode="${1:-backup}"

fail() {
    printf '%s ERROR: %s\n' "$(date -Is)" "$*" >&2
    exit 1
}

[[ "$mode" == backup || "$mode" == --check ]] || fail 'Unsupported argument'
mountpoint -q "$mount_root" || fail 'Backup disk is not mounted'
[[ "$(findmnt -n -o UUID -T "$mount_root")" == "$expected_uuid" ]] || fail 'Unexpected backup disk UUID'
mountpoint -q /opt/gaia/backups || fail 'Compatibility backup mount is missing'
[[ "$(findmnt -n -o UUID -T /opt/gaia/backups)" == "$expected_uuid" ]] || fail 'Compatibility path is not on the backup disk'
[[ -d "$output_dir" && -w "$output_dir" ]] || fail 'Backup directory is not writable'
exec 9>"$backup_root/.daily-database-backup.lock"
flock -n 9 || fail 'Another database backup is running'
available_bytes=$(df -B1 --output=avail "$mount_root" | tail -n 1 | tr -d ' ')
(( available_bytes >= 68719476736 )) || fail 'Less than 64 GiB free on backup disk'
[[ "$(docker inspect --format '{{.State.Running}}' gaia-postgres)" == true ]] || fail 'PostgreSQL container is not running'
docker exec gaia-postgres sh -ec 'exec psql -U "${POSTGRES_USER:-gaia_app}" -d "${POSTGRES_DB:-gaia}" -v ON_ERROR_STOP=1 -Atqc "SELECT 1"' | grep -qx 1 || fail 'Database connection check failed'
if [[ "$mode" == --check ]]; then
    printf '%s PREFLIGHT PASS\n' "$(date -Is)"
    exit 0
fi

staging=$(mktemp -d "$backup_root/.daily-backup.XXXXXX")
trap 'backup_status=$?; rm -rf -- "$staging"; if (( backup_status != 0 )); then printf "%s ERROR: backup failed, staging removed (exit %s)\n" "$(date -Is)" "$backup_status" >&2; fi; exit "$backup_status"' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
basename="gaia-nightly-$(date -u +%Y%m%dT%H%M%SZ).dump"
partial="$staging/$basename"
target="$output_dir/$basename"
[[ ! -e "$target" && ! -e "$target.sha256" ]] || fail 'Backup filename collision'
printf '%s START database backup to HDD\n' "$(date -Is)"
docker exec gaia-postgres sh -ec 'exec timeout -s TERM -k 60 10800 pg_dump -U "${POSTGRES_USER:-gaia_app}" -d "${POSTGRES_DB:-gaia}" -Fc --no-owner --no-privileges' \
    | tee "$partial" | sha256sum > "$staging/stream.sha256"
[[ -s "$partial" ]] || fail 'Database dump is empty'
postgres_image=$(docker inspect --format '{{.Image}}' gaia-postgres)
docker run --rm --network none --read-only --user "$(id -u):$(id -g)" \
    --mount "type=bind,src=$partial,dst=/backup.dump,readonly" \
    --entrypoint pg_restore "$postgres_image" --list /backup.dump > "$staging/toc"
[[ -s "$staging/toc" ]] || fail 'Archive table of contents is empty'
read -r stream_hash remainder < "$staging/stream.sha256"
[[ "$remainder" == - ]] || fail 'Unexpected stream checksum record'
disk_hash=$(sha256sum "$partial" | cut -d ' ' -f 1)
[[ "$stream_hash" == "$disk_hash" ]] || fail 'Written dump checksum differs from source stream'
printf '%s  %s\n' "$disk_hash" "$basename" > "$staging/$basename.sha256"
sync -f "$partial"
mv "$staging/$basename.sha256" "$target.sha256"
mv "$partial" "$target"
sync -f "$output_dir"
printf '%s SUCCESS %s (%s bytes)\n' "$(date -Is)" "$target" "$(stat -c %s "$target")"
# La retention e di move-gaia-backups-to-nas.sh, che verifica prima la copia sul NAS.
