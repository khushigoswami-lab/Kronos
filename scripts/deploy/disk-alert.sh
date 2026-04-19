#!/usr/bin/env bash
# Hourly disk-usage alert.
#
# Thresholds (percent used on /):
#   >= 80 → warn (notify once every 4h)
#   >= 90 → critical (notify once per hour)
#   >= 95 → critical + auto-run narrow last-ditch prune (only here — the
#           weekly cleanup handles routine growth)
#
# Notification channel: optional Slack-compatible webhook read from
#   /etc/bni-tlr/disk-alert.env (DISK_ALERT_WEBHOOK_URL=https://...)
# If unset, writes a banner to /etc/motd.d/99-disk-alert so the next SSH
# login surfaces it.
#
# Install once per VM:
#   sudo cp scripts/deploy/disk-alert.{service,timer} /etc/systemd/system/
#   sudo systemctl daemon-reload
#   sudo systemctl enable --now disk-alert.timer

set -u

STAMP_DIR="/var/run"
STAMP_WARN="${STAMP_DIR}/disk-alert.warn.stamp"
STAMP_CRIT="${STAMP_DIR}/disk-alert.crit.stamp"
MOTD_FILE="/etc/motd.d/99-disk-alert"

# Optional webhook + other config
if [[ -f /etc/bni-tlr/disk-alert.env ]]; then
    # shellcheck disable=SC1091
    source /etc/bni-tlr/disk-alert.env
fi
WEBHOOK_URL="${DISK_ALERT_WEBHOOK_URL:-}"

HOST=$(hostname -s 2>/dev/null || echo "host")
PCT=$(df --output=pcent / | tail -1 | tr -d ' %')

if ! [[ "$PCT" =~ ^[0-9]+$ ]]; then
    echo "[disk-alert] could not parse df output; exiting"
    exit 0
fi

# Get top disk consumers for the alert body (docker first since that's the usual suspect)
TOP_DOCKER=$(du -sh /var/lib/docker/overlay2 /var/lib/docker/volumes /var/lib/docker/buildkit 2>/dev/null | sort -rh | head -3 | awk '{printf "%s: %s\\n", $2, $1}')

post_webhook() {
    local severity="$1"
    local message="$2"
    [[ -z "$WEBHOOK_URL" ]] && return 0
    # Slack incoming-webhook compatible payload. Other webhook formats (Discord,
    # Teams) generally accept `text` too.
    curl -sS -X POST -H 'Content-Type: application/json' --max-time 10 \
        -d "$(printf '{"text": "*[%s] %s disk alert*\\n%s"}' "$severity" "$HOST" "$message")" \
        "$WEBHOOK_URL" >/dev/null || true
}

write_motd() {
    local severity="$1"
    local message="$2"
    mkdir -p "$(dirname "$MOTD_FILE")" 2>/dev/null || true
    {
        echo "!!! ${severity} DISK ALERT on ${HOST}"
        echo "${message}"
        echo "(stamped $(date -Iseconds); scripts/deploy/disk-alert.sh)"
    } > "$MOTD_FILE" 2>/dev/null || true
}

notify_once_per() {
    # $1 = stamp file; $2 = min interval seconds; returns 0 if we should notify now
    local stamp="$1"
    local interval="$2"
    if [[ -f "$stamp" ]]; then
        local last_ts
        last_ts=$(stat -c %Y "$stamp" 2>/dev/null || echo 0)
        local now_ts
        now_ts=$(date +%s)
        if (( now_ts - last_ts < interval )); then
            return 1
        fi
    fi
    touch "$stamp"
    return 0
}

# Compose the alert body once — every severity reuses it.
msg=$(printf 'Root partition: %s%%\nTop consumers under /var/lib/docker:\n%s\nMitigation: scripts/deploy/docker-cleanup.sh' "$PCT" "$TOP_DOCKER")

if (( PCT >= 95 )); then
    # Critical + auto-rescue. Only this tier takes destructive action; narrow
    # filter so it can't nuke something currently in use.
    if notify_once_per "$STAMP_CRIT" 3600; then
        post_webhook "CRITICAL 95%" "$msg"
        write_motd   "CRITICAL 95%" "$msg"
        echo "[disk-alert] CRITICAL ${PCT}% — running auto-rescue prune"
        docker system prune -f --filter 'until=1h' --volumes >/dev/null 2>&1 || true
        docker builder prune -f --keep-storage 500m >/dev/null 2>&1 || true
    fi
elif (( PCT >= 90 )); then
    if notify_once_per "$STAMP_CRIT" 3600; then
        post_webhook "CRITICAL 90%" "$msg"
        write_motd   "CRITICAL 90%" "$msg"
        echo "[disk-alert] CRITICAL ${PCT}%"
    fi
elif (( PCT >= 80 )); then
    if notify_once_per "$STAMP_WARN" 14400; then
        post_webhook "WARN 80%" "$msg"
        write_motd   "WARN 80%" "$msg"
        echo "[disk-alert] WARN ${PCT}%"
    fi
else
    # Below threshold — clear any stale motd banner.
    [[ -f "$MOTD_FILE" ]] && rm -f "$MOTD_FILE"
    # Silent success. Uncomment next line during install verification.
    # echo "[disk-alert] OK ${PCT}%"
fi

exit 0
