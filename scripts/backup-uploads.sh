#!/usr/bin/env bash
# Profile uploads disk-to-disk backup.
#
# Copies <source> to <dest>/<YYYY-MM-DD>/, hardlink-deduped against the most
# recent prior dated directory under <dest>. Prunes directories older than
# RETENTION_DAYS. Logs to <dest>/backup.log.
#
# Usage:
#   scripts/backup-uploads.sh --source <upload-dir> --dest <backup-root>
#                             [--retention-days N] [--dry-run]
#
# See docs/runbooks/profile-backup.md for scheduling on dev (Windows Task
# Scheduler) and prod (Linux cron).

set -euo pipefail

SOURCE=""
DEST=""
RETENTION_DAYS=30
DRY_RUN=0

usage() {
  sed -n '2,12p' "$0" >&2
  exit 2
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --source) SOURCE="$2"; shift 2 ;;
    --dest) DEST="$2"; shift 2 ;;
    --retention-days) RETENTION_DAYS="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage ;;
    *) echo "Unknown arg: $1" >&2; usage ;;
  esac
done

[[ -z "$SOURCE" || -z "$DEST" ]] && usage
[[ -d "$SOURCE" ]] || { echo "Source dir not found: $SOURCE" >&2; exit 1; }

mkdir -p "$DEST"
LOG="$DEST/backup.log"
TODAY="$(date +%Y-%m-%d)"
TARGET="$DEST/$TODAY"

# Find the most recent prior dated dir for hardlink dedup. Pure shell glob so
# this runs identically on git-bash (Windows) and Linux.
PREV=""
for d in $(ls -1 "$DEST" 2>/dev/null | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' | sort -r); do
  if [[ "$d" != "$TODAY" && -d "$DEST/$d" ]]; then
    PREV="$DEST/$d"
    break
  fi
done

LINK_DEST_ARG=()
if [[ -n "$PREV" ]]; then
  LINK_DEST_ARG=(--link-dest="$PREV")
fi

DRY_RUN_ARG=()
[[ $DRY_RUN -eq 1 ]] && DRY_RUN_ARG=(--dry-run)

{
  echo "[$(date -Iseconds)] backup start: source=$SOURCE dest=$TARGET prev=${PREV:-<none>} dry-run=$DRY_RUN"
  rsync -a --delete "${DRY_RUN_ARG[@]}" "${LINK_DEST_ARG[@]}" "$SOURCE/" "$TARGET/"

  if [[ $DRY_RUN -eq 0 ]]; then
    SIZE="$(du -sh "$TARGET" 2>/dev/null | awk '{print $1}')"
    echo "[$(date -Iseconds)] backup ok: $TARGET ($SIZE)"

    # Prune dated dirs older than RETENTION_DAYS. find -mtime needs an integer.
    find "$DEST" -maxdepth 1 -mindepth 1 -type d \
      -regextype posix-extended -regex '.*/[0-9]{4}-[0-9]{2}-[0-9]{2}$' \
      -mtime "+$RETENTION_DAYS" -print -exec rm -rf {} + || true
  else
    echo "[$(date -Iseconds)] backup ok (dry-run): $TARGET"
  fi
} | tee -a "$LOG"
