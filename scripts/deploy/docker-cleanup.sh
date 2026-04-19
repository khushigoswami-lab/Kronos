#!/usr/bin/env bash
# Weekly docker cleanup — prunes unused images and caps build cache.
#
# Scheduled via docker-cleanup.timer (Sunday 03:00 local). Installed once per VM:
#
#   sudo cp scripts/deploy/docker-cleanup.{service,timer} /etc/systemd/system/
#   sudo systemctl daemon-reload
#   sudo systemctl enable --now docker-cleanup.timer
#
# Exits 0 even on partial failure — cron shouldn't page on this; problems surface
# in `journalctl -u docker-cleanup.service`.

set -u

summary() {
    local before_root before_docker after_root after_docker
    before_root="${1:-?}"
    before_docker="${2:-?}"
    after_root=$(df --output=pcent / | tail -1 | tr -d ' %' || echo '?')
    after_docker=$(df --output=pcent /var/lib/docker 2>/dev/null | tail -1 | tr -d ' %' || echo "$after_root")
    echo "[docker-cleanup] disk before: / ${before_root}%, /var/lib/docker ${before_docker}%"
    echo "[docker-cleanup] disk after:  / ${after_root}%, /var/lib/docker ${after_docker}%"
}

BEFORE_ROOT=$(df --output=pcent / | tail -1 | tr -d ' %' || echo '?')
BEFORE_DOCKER=$(df --output=pcent /var/lib/docker 2>/dev/null | tail -1 | tr -d ' %' || echo "$BEFORE_ROOT")

echo "[docker-cleanup] starting at $(date -Iseconds)"

# Prune images not associated with a running container AND untagged for >7 days.
# `until=168h` = 7 days; keeps the recent working set available for rollback.
if docker image prune -a --filter "until=168h" -f; then
    echo "[docker-cleanup] image prune OK"
else
    echo "[docker-cleanup] image prune returned non-zero (continuing)"
fi

# Cap BuildKit build cache at 2 GB. Anything older evicted.
# --reserved-space replaces the deprecated --keep-storage in newer Docker builds;
# semantics are identical (keep at least N of cache).
if docker builder prune -f --reserved-space 2g; then
    echo "[docker-cleanup] builder prune OK"
else
    echo "[docker-cleanup] builder prune returned non-zero (continuing)"
fi

# Remove stopped containers (should be none given compose restart=always, but
# pipeline one-shot jobs can leave them if cleanup was interrupted).
docker container prune -f --filter "until=24h" >/dev/null 2>&1 || true

summary "$BEFORE_ROOT" "$BEFORE_DOCKER"
echo "[docker-cleanup] done at $(date -Iseconds)"
exit 0
