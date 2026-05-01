#!/usr/bin/env bash
# ============================================================================
# Temporary off-host backup for the PPT-rebuild window
# ----------------------------------------------------------------------------
# Streams the prod Postgres DB + member-uploaded volumes to the GitLab VM
# nightly. No local intermediate files (no extra disk pressure on prod).
# Retention: rolling N days on the destination only.
#
# Designed to run on the prod VM (192.168.2.25) via cron at 02:00 IST.
#
# This script is intentionally TEMPORARY — once the new PPT pipeline is
# verified end-to-end on a clean restore, both this script and the cron
# entry can be removed. See docs/runbooks/temporary-backup.md.
# ============================================================================

set -euo pipefail

# ── Config (env-overridable for testing) ─────────────────────────────────────
DEST_HOST="${BACKUP_DEST_HOST:-bni@192.168.2.30}"
DEST_DIR="${BACKUP_DEST_DIR:-/srv/backups/kronos}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"

DB_CONTAINER="${BACKUP_DB_CONTAINER:-bni-tlr-db-1}"
DB_USER="${BACKUP_DB_USER:-bni_user}"
DB_NAME="${BACKUP_DB_NAME:-bni_tlr}"

# Member-submitted data volumes. Skips silently if a volume doesn't exist
# (different deploys / older states). PPT-service-internal volumes
# (slide_content, ppt_*) are NOT backed up — they get rebuilt from code.
VOLUMES_DEFAULT=(
  "bni-tlr_uploads_data"     # MediaPreviewCard uploads (photos / logos / videos / products)
  "bni-tlr_member_photos"    # BNI scraper member photos
  "bni-tlr_profile_uploads"  # legacy profile asset path
)
# Allow override via env (space-separated list).
read -r -a VOLUMES <<<"${BACKUP_VOLUMES:-${VOLUMES_DEFAULT[*]}}"

DATE=$(date +%Y-%m-%d)
DAY_DIR="$DEST_DIR/$DATE"

# ── Helpers ──────────────────────────────────────────────────────────────────
log()  { printf "[%s] %s\n" "$(date -Iseconds)" "$*" ; }
fail() { log "ERROR: $*" >&2 ; exit 1 ; }

ssh_dest() {
  # Single SSH wrapper — strict host key but uses the user's known_hosts.
  # BatchMode so cron runs don't hang on a missing key.
  ssh -o BatchMode=yes "$DEST_HOST" "$@"
}

ensure_dest() {
  log "Ensuring destination dir $DEST_HOST:$DAY_DIR"
  ssh_dest "mkdir -p '$DAY_DIR'"
}

backup_db() {
  local out="$DAY_DIR/db.sql.gz"
  log "Streaming DB $DB_NAME → $DEST_HOST:$out"
  # Stream pg_dump → gzip → ssh stdin. If any stage fails, set -o pipefail
  # bubbles the error up and the script aborts before writing further files.
  docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" "$DB_NAME" \
    | gzip -c \
    | ssh_dest "cat > '$out' && wc -c < '$out'" \
    | xargs -I {} log "  DB dump: {} bytes"
}

backup_volume() {
  local vol="$1"
  if ! docker volume inspect "$vol" >/dev/null 2>&1; then
    log "  volume $vol does not exist; skipping"
    return 0
  fi
  local out="$DAY_DIR/$vol.tgz"
  log "Streaming volume $vol → $DEST_HOST:$out"
  # Run a throwaway alpine container with the volume mounted read-only and
  # tar/gzip its contents straight to the destination via SSH.
  docker run --rm -v "$vol:/data:ro" alpine:3 \
    tar czf - -C /data . \
    | ssh_dest "cat > '$out' && wc -c < '$out'" \
    | xargs -I {} log "  $vol tar: {} bytes"
}

prune_old() {
  log "Pruning $DEST_HOST:$DEST_DIR snapshots older than $RETENTION_DAYS days"
  # YYYY-MM-DD dirs only — don't accidentally delete neighbours.
  ssh_dest "find '$DEST_DIR' -maxdepth 1 -mindepth 1 -type d \
    -regextype posix-extended -regex '.*/[0-9]{4}-[0-9]{2}-[0-9]{2}\$' \
    -mtime +$RETENTION_DAYS -print -exec rm -rf {} +"
}

verify_remote() {
  log "Listing snapshots on $DEST_HOST:$DEST_DIR"
  ssh_dest "ls -la '$DEST_DIR/'"
}

# ── Main ─────────────────────────────────────────────────────────────────────
main() {
  log "==== temp-backup start (date=$DATE, dest=$DEST_HOST:$DAY_DIR) ===="
  command -v docker >/dev/null 2>&1 || fail "docker not on PATH"
  ssh_dest "true" >/dev/null 2>&1 || fail "SSH to $DEST_HOST failed (key trust missing?)"

  ensure_dest
  backup_db
  local v
  for v in "${VOLUMES[@]}"; do
    backup_volume "$v"
  done
  prune_old
  verify_remote
  log "==== temp-backup done ===="
}

main "$@"
