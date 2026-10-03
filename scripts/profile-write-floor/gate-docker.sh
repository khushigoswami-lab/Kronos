#!/usr/bin/env bash
# Start or remove the isolated temporary profile-write retry gate.  This is an
# operator helper only: it performs no deployment and will not start until the
# separate metric-plus-worker drain verifier accepts the current state.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OWNER_LABEL="profile-write-floor.owner"
OWNER_VALUE="mr-h"
IMAGE="python:3.12-alpine"
ACTION=""
NAME="profile-write-floor"
NETWORK=""
HOST=""
METRICS_URL=""
SERVICE=""
WORKER_CHECK_COMMAND=""
DRAIN_TIMEOUT_SECONDS="60"

usage() {
  cat <<'EOF'
Usage:
  gate-docker.sh start --network NAME --host HOST --metrics-url URL --service SERVICE --worker-check-command COMMAND [--name NAME] [--image IMAGE] [--drain-timeout-seconds N]
  gate-docker.sh stop --name NAME
  gate-docker.sh print-rule --host HOST

The start command installs the retry gate first, then requires the named
Traefik service to report zero open connections and the operator-provided
worker check to exit zero. It creates no database/media/credential mounts and
uses Docker labels only.
EOF
}

die() {
  echo "profile-write-floor: $*" >&2
  exit 2
}

require_value() {
  [[ $# -ge 2 ]] || die "missing value for $1"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    start|stop|print-rule)
      [[ -z "$ACTION" ]] || die "only one action is allowed"
      ACTION="$1"
      shift
      ;;
    --name) require_value "$@"; NAME="$2"; shift 2 ;;
    --network) require_value "$@"; NETWORK="$2"; shift 2 ;;
    --host) require_value "$@"; HOST="$2"; shift 2 ;;
    --metrics-url) require_value "$@"; METRICS_URL="$2"; shift 2 ;;
    --service) require_value "$@"; SERVICE="$2"; shift 2 ;;
    --worker-check-command) require_value "$@"; WORKER_CHECK_COMMAND="$2"; shift 2 ;;
    --image) require_value "$@"; IMAGE="$2"; shift 2 ;;
    --drain-timeout-seconds) require_value "$@"; DRAIN_TIMEOUT_SECONDS="$2"; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) die "unknown argument $1" ;;
  esac
done

[[ -n "$ACTION" ]] || { usage; exit 2; }
[[ "$NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || die "invalid container name"

container_owner() {
  docker inspect --format "{{ index .Config.Labels \"${OWNER_LABEL}\" }}" "$1" 2>/dev/null || true
}

write_floor_rule() {
  local host="$1"
  cat <<EOF
Host(\`${host}\`) && !Method(\`GET\`) && !Method(\`HEAD\`) && !Method(\`OPTIONS\`) && (Path(\`/api/profile\`) || Path(\`/api/profile/upload\`) || PathRegexp(\`^/api/profile/[^/]+$\`) || PathRegexp(\`^/api/public/[^/]+/members/[^/]+/profile$\`) || PathRegexp(\`^/api/public/[^/]+/members/[^/]+/profile/draft$\`) || PathRegexp(\`^/api/public/[^/]+/members/[^/]+/profile/review-decision/[^/]+/ack$\`) || PathRegexp(\`^/api/public/[^/]+/upload$\`) || PathRegexp(\`^/api/chapters/[^/]+/members$\`) || PathRegexp(\`^/api/chapters/[^/]+/members/[^/]+$\`) || PathRegexp(\`^/api/chapters/[^/]+/members/[^/]+/(profile|connections)$\`) || PathRegexp(\`^/api/chapters/[^/]+/profiles$\`) || PathRegexp(\`^/api/chapters/[^/]+/profile-submissions/[^/]+$\`) || PathRegexp(\`^/api/chapters/[^/]+/import(/(detect|preview))?$\`) || PathRegexp(\`^/api/chapters/[^/]+/slide-content/[^/]+/upload$\`) || PathRegexp(\`^/api/chapters/[^/]+/audio-tracks(/[^/]+)?$\`) || PathRegexp(\`^/api/chapters/[^/]+/theme$\`) || Path(\`/api/uploads/layout-asset\`) || Path(\`/api/ppt/upload-photo\`) || Path(\`/api/internal/bni-fetch/submit-profile\`) || Path(\`/api/internal/bni-fetch/submit\`))
EOF
}

case "$ACTION" in
  print-rule)
    [[ -n "$HOST" ]] || die "--host is required"
    write_floor_rule "$HOST"
    ;;
  stop)
    if docker inspect "$NAME" >/dev/null 2>&1; then
      [[ "$(container_owner "$NAME")" == "$OWNER_VALUE" ]] || die "refusing to remove an unowned container"
      docker rm --force "$NAME" >/dev/null
    fi
    ;;
  start)
    [[ -n "$NETWORK" && -n "$HOST" && -n "$METRICS_URL" && -n "$SERVICE" && -n "$WORKER_CHECK_COMMAND" ]] || die "start requires network, host, metrics URL, service, and worker check"
    [[ "$HOST" =~ ^[A-Za-z0-9.-]+$ ]] || die "invalid host"
    docker network inspect "$NETWORK" >/dev/null
    if docker inspect "$NAME" >/dev/null 2>&1; then
      die "container name already exists"
    fi

    RULE="$(write_floor_rule "$HOST")"
    docker run --detach --rm --name "$NAME" \
      --network "$NETWORK" \
      --read-only \
      --cap-drop ALL \
      --security-opt no-new-privileges \
      --pids-limit 32 \
      --memory 64m \
      --cpus 0.25 \
      --mount "type=bind,src=$SCRIPT_DIR/gate.py,dst=/app/gate.py,readonly" \
      --label "${OWNER_LABEL}=${OWNER_VALUE}" \
      --label "traefik.enable=true" \
      --label "traefik.docker.network=${NETWORK}" \
      --label "traefik.http.routers.${NAME}.rule=${RULE}" \
      --label "traefik.http.routers.${NAME}.priority=100000" \
      --label "traefik.http.routers.${NAME}.entrypoints=web" \
      --label "traefik.http.services.${NAME}.loadbalancer.server.port=8080" \
      "$IMAGE" python /app/gate.py >/dev/null

    # The floor is intentionally active before this observation.  If a worker
    # remains busy, retain the gate and fail; an operator may inspect or
    # explicitly remove only this owned container after resolving the drain.
    python "$SCRIPT_DIR/verify-drain.py" \
      --metrics-url "$METRICS_URL" \
      --service "$SERVICE" \
      --worker-check-command "$WORKER_CHECK_COMMAND" \
      --timeout-seconds "$DRAIN_TIMEOUT_SECONDS" >/dev/null
    ;;
esac
