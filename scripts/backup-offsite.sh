#!/usr/bin/env bash
set -euo pipefail

log() {
  printf '[%s] %s\n' "$(date --iso-8601=seconds)" "$*"
}

fail() {
  log "ERROR: $*"
  exit 1
}

: "${OFFSITE_HOST:?Set OFFSITE_HOST (for example backup-user@backup.example.com)}"
: "${OFFSITE_PATH:?Set OFFSITE_PATH (an absolute path on the remote host)}"
: "${OFFSITE_KEY:?Set OFFSITE_KEY to the SSH private-key file path}"

[[ "$OFFSITE_HOST" =~ ^[A-Za-z0-9._@-]+$ ]] ||
  fail "OFFSITE_HOST contains unsupported characters"
[[ "$OFFSITE_PATH" =~ ^/[A-Za-z0-9._/-]+$ ]] ||
  fail "OFFSITE_PATH must be an absolute path without spaces or shell characters"
[[ "/$OFFSITE_PATH/" != *"/../"* ]] ||
  fail "OFFSITE_PATH must not contain parent-directory components"
[[ -r "$OFFSITE_KEY" ]] || fail "Cannot read SSH key: $OFFSITE_KEY"
command -v docker >/dev/null || fail "docker is required"
command -v rsync >/dev/null || fail "rsync is required"
command -v ssh >/dev/null || fail "ssh is required"
command -v flock >/dev/null || fail "flock is required"

lock_file="${TMPDIR:-/tmp}/naillog-backup-offsite.lock"
exec 9>"$lock_file"
if ! flock -n 9; then
  log "Another off-site backup copy is running; nothing to do."
  exit 0
fi

backup_volume="${BACKUP_VOLUME:-naillog_backups}"
backup_root="$(docker volume inspect "$backup_volume" --format '{{.Mountpoint}}')" ||
  fail "Could not inspect Docker volume: $backup_volume"
[[ -d "$backup_root" ]] || fail "Backup volume path is not a directory: $backup_root"

ssh_command="ssh -i $(printf '%q' "$OFFSITE_KEY") -o BatchMode=yes"
log "Preparing remote backup directory on $OFFSITE_HOST."
ssh -i "$OFFSITE_KEY" -o BatchMode=yes "$OFFSITE_HOST" \
  "mkdir -p -- '$OFFSITE_PATH'"

shopt -s nullglob
copied=0
for run_dir in "$backup_root"/*; do
  [[ -d "$run_dir" && ! -L "$run_dir" ]] || continue
  folder="${run_dir##*/}"
  # Completed runs only (.tmp and .incomplete are skipped): new readable names like
  # 2026-12-12_21-28-36_b56f4669, or the full run ID used by older backups.
  [[ "$folder" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}_[0-9a-f]{8}$ \
    || "$folder" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] \
    || continue

  log "Copying completed backup folder $folder."
  # File names contain patient HNs, so log totals only, never per-file lines.
  rsync --archive --no-owner --no-group --human-readable --stats \
    --rsh="$ssh_command" -- "$run_dir/" \
    "$OFFSITE_HOST:$OFFSITE_PATH/$folder/"
  copied=$((copied + 1))
done

if (( copied == 0 )); then
  log "No completed backup run folders found."
else
  log "Off-site copy finished; processed $copied completed run folder(s)."
fi
