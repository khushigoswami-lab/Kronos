#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# Rollback Script for BNI TLR Tracker
# Rolls back to a previous image tag, either specified as an argument or
# read from .last-deploy-tag.prev (saved by the deploy script).
# Usage: ./scripts/rollback.sh [IMAGE_TAG]
# Exit codes: 0 = success, 1 = failure
# ---------------------------------------------------------------------------

# -- Resolve project root (directory containing this script's parent) -------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

# -- Color helpers with timestamps ------------------------------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info()  { echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] [INFO]${NC}  $*"; }
log_warn()  { echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] [WARN]${NC}  $*"; }
log_error() { echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] [ERROR]${NC} $*"; }

# shellcheck disable=SC1091
source "$SCRIPT_DIR/lib/release-safety.sh"

# Preserve the CLI request, but do not inspect the authoritative accepted
# receipt until this process owns the same host lock as a deploy or cleanup.
ROLLBACK_TAG_REQUESTED="${1:-}"

# -- Step 2: Compose files --------------------------------------------------
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
log_info "Using compose files: $COMPOSE_FILES"

# -- Step 3: Serialize and determine rollback tag ---------------------------
release_lock_acquire
ROLLBACK_TAG="$ROLLBACK_TAG_REQUESTED"
if [[ -z "$ROLLBACK_TAG" ]]; then
    ROLLBACK_TAG="$(release_previous_tag 2>/dev/null || true)"
    if [[ -n "$ROLLBACK_TAG" ]]; then
        log_info "No tag argument provided — using the accepted release receipt's previous tag"
    else
        log_error "No tag argument provided and .last-deploy-tag.prev not found."
        echo "Usage: $0 [IMAGE_TAG]"
        exit 1
    fi
fi

if [[ -z "$ROLLBACK_TAG" ]]; then
    log_error "Rollback tag is empty. Cannot proceed."
    exit 1
fi

log_info "Starting rollback to IMAGE_TAG=$ROLLBACK_TAG"

if ! release_assert_preservation_floor "$ROLLBACK_TAG"; then
    exit 1
fi

# -- Step 4: Source production secrets --------------------------------------
if [[ -f .env.production ]]; then
    log_info "Sourcing .env.production"
    set -a
    # shellcheck disable=SC1091
    source .env.production
    set +a
else
    log_warn ".env.production not found — relying on environment variables"
fi

# -- Step 5: Export IMAGE_TAG -----------------------------------------------
export IMAGE_TAG="$ROLLBACK_TAG"
log_info "Exported IMAGE_TAG=$IMAGE_TAG"
release_record_attempt "$ROLLBACK_TAG" rollback-started

# -- Step 6: Docker login (only if CI_REGISTRY is set) ---------------------
if [[ -n "${CI_REGISTRY:-}" ]]; then
    log_info "Logging in to container registry at $CI_REGISTRY..."
    echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
    log_info "Registry login successful"
else
    log_warn "CI_REGISTRY not set — skipping docker login (manual deploy mode)"
fi

# -- Step 6: Pull previous images ------------------------------------------
# Bulk `docker compose pull` exits 0 even on per-service auth/registry
# failures. Pull per-service and verify the image is actually present
# locally before the swap, otherwise --no-recreate silently leaves the
# wrong sha running (same class of bug as the forward deploy path).
#
# Compose service names don't always match the image path in the registry
# (bni-worker -> .../worker), so build the expected ref via SVC_IMAGE.
declare -A SVC_IMAGE=( [app]=app [ppt-service]=ppt-service [bni-worker]=worker )
declare -A PULLED_IMAGE_IDS=()
log_info "Pulling images for tag $IMAGE_TAG..."
for svc in app ppt-service bni-worker; do
    # shellcheck disable=SC2086
    docker compose $COMPOSE_FILES pull "$svc" || {
        log_error "Pull failed for $svc"
        exit 1
    }
    expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
    if ! docker image inspect "$expected" >/dev/null 2>&1; then
        log_error "Image $expected not present after pull — rollback aborted"
        exit 1
    fi
    image_id="$(docker image inspect --format '{{.Id}}' "$expected" 2>/dev/null || true)"
    if [[ -z "$image_id" || "$image_id" == "<no value>" ]]; then
        log_error "Image $expected has no immutable local image ID after pull — rollback aborted"
        exit 1
    fi
    PULLED_IMAGE_IDS[$svc]="$image_id"
    log_info "Verified $expected is locally present as $image_id"
done
log_info "Images pulled successfully"

# -- Step 6.1: Record candidate rollback digests ----------------------------
ATTEMPT_DIGEST_FILE=".last-deploy-attempt-digests"
: > "$ATTEMPT_DIGEST_FILE"
for svc in app ppt-service bni-worker; do
    expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
    digest=$(docker inspect --format '{{index .RepoDigests 0}}' "$expected" 2>/dev/null || true)
    if [[ -z "$digest" || "$digest" == "<no value>" ]]; then
        digest=$(docker inspect --format '{{.Id}}' "$expected" 2>/dev/null || echo "unknown")
    fi
    echo "${svc}=${digest}" >> "$ATTEMPT_DIGEST_FILE"
done
log_info "Recorded rollback candidate image digests: $(tr '\n' ' ' < "$ATTEMPT_DIGEST_FILE")"

# -- Oldest-container picker -------------------------------------------------
# Sort by .Created ascending and return the oldest container ID.
oldest_container_id() {
    local svc="$1"
    local ids
    # shellcheck disable=SC2086
    ids=$(docker compose $COMPOSE_FILES ps -q "$svc")
    if [[ -z "$ids" ]]; then
        return 0
    fi
    local count
    count=$(echo "$ids" | wc -l)
    if [[ "$count" -eq 1 ]]; then
        echo "$ids"
        return 0
    fi
    echo "$ids" | xargs -r docker inspect --format '{{.Created}} {{.Id}}' \
        | sort \
        | head -1 \
        | awk '{print $2}'
}

assert_new_service_image() {
    local svc="$1"
    local newest_ctr
    local expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
    local expected_image_id="${PULLED_IMAGE_IDS[$svc]:-}"
    newest_ctr="$(release_newest_container_id "$svc")"
    if [[ -z "$newest_ctr" ]]; then
        log_error "$svc has no replacement container to verify"
        return 1
    fi
    if [[ -z "$expected_image_id" ]]; then
        log_error "$svc has no captured immutable candidate image ID"
        return 1
    fi
    release_assert_container_image "$newest_ctr" "$expected" "$expected_image_id" || return 1
    log_info "$svc replacement $newest_ctr confirmed running $expected ($expected_image_id)"
}

# -- Step 7: Rolling restart app (scale up, wait healthy, remove old) -------
log_info "Scaling app to 2 instances (old + new)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --scale app=2 --no-recreate app

NEW_HEALTHY=false
for attempt in $(seq 1 60); do
    HEALTHY_COUNT=$(docker compose $COMPOSE_FILES ps app --format json 2>/dev/null \
        | grep -c '"healthy"' || echo "0")
    if [[ "$HEALTHY_COUNT" -ge 2 ]]; then
        NEW_HEALTHY=true
        log_info "Both app containers healthy after ${attempt}s"
        break
    fi
    sleep 1
done
if [[ "$NEW_HEALTHY" != "true" ]]; then
    release_record_attempt "$ROLLBACK_TAG" app-readiness-failed
    log_error "New app container not healthy after 60s; preserving accepted app/PPT pair"
    exit 1
fi

OLD_CONTAINER=$(oldest_container_id app)
if ! assert_new_service_image app; then
    release_record_attempt "$ROLLBACK_TAG" app-image-identity-failed
    log_error "New app image identity failed; preserving accepted app/PPT pair"
    exit 1
fi

# -- Step 8: Rolling restart ppt-service (same pattern) ---------------------
log_info "Scaling ppt-service to 2 instances..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --scale ppt-service=2 --no-recreate ppt-service

PPT_HEALTHY=false
for attempt in $(seq 1 30); do
    HEALTHY_COUNT=$(docker compose $COMPOSE_FILES ps ppt-service --format json 2>/dev/null \
        | grep -c '"healthy"' || echo "0")
    if [[ "$HEALTHY_COUNT" -ge 2 ]]; then
        PPT_HEALTHY=true
        log_info "Both ppt-service containers healthy after ${attempt}s"
        break
    fi
    sleep 1
done
if [[ "$PPT_HEALTHY" != "true" ]]; then
    release_record_attempt "$ROLLBACK_TAG" ppt-readiness-failed
    log_error "New ppt-service not healthy after 30s; preserving accepted app/PPT pair"
    exit 1
fi

OLD_PPT=$(oldest_container_id ppt-service)
if ! assert_new_service_image ppt-service; then
    release_record_attempt "$ROLLBACK_TAG" ppt-image-identity-failed
    log_error "New ppt-service image identity failed; preserving accepted app/PPT pair"
    exit 1
fi
OLD_PPT=$(oldest_container_id ppt-service)

# -- Smoke-test URL builder -------------------------------------------------
# Returns the health-check URL for smoke tests. Mirrors the same helper in
# deploy-zero-downtime.sh so both scripts stay in sync on the active hostname.
get_smoke_url() {
    echo "https://${PUBLIC_HOSTNAME:-kronos.letsdoitsmartly.com}/api/health"
}

# -- Step 9: Graceful restart worker ----------------------------------------
log_info "Rolling back bni-worker (SIGTERM -> graceful shutdown -> new start)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps bni-worker
log_info "bni-worker rolled back"
if ! assert_new_service_image bni-worker; then
    release_record_attempt "$ROLLBACK_TAG" worker-image-identity-failed
    log_error "bni-worker image identity failed; preserving accepted app/PPT pair"
    exit 1
fi

# -- Step 10: Smoke test ----------------------------------------------------
SMOKE_URL=$(get_smoke_url)
log_info "Running smoke test against $SMOKE_URL..."
SMOKE_OK=false
for i in $(seq 1 5); do
    if curl -sf "$SMOKE_URL" > /dev/null 2>&1; then
        SMOKE_OK=true
        log_info "Smoke test passed on attempt $i"
        break
    fi
    log_warn "Smoke test attempt $i/5 failed — retrying in 5s..."
    sleep 5
done

if [[ "$SMOKE_OK" != "true" ]]; then
    release_record_attempt "$ROLLBACK_TAG" smoke-failed
    log_error "Smoke test failed after 5 attempts; preserving accepted app/PPT pair"
    exit 1
fi

# Both replacements are healthy, exactly identified, and smoke-tested. Only
# now remove the pair that was serving before this rollback attempt.
if [[ -n "$OLD_CONTAINER" ]]; then
    log_info "Stopping old app container $OLD_CONTAINER..."
    docker stop "$OLD_CONTAINER" > /dev/null 2>&1
    docker rm "$OLD_CONTAINER" > /dev/null 2>&1
    log_info "Old app container removed"
fi
if [[ -n "$OLD_PPT" ]]; then
    log_info "Stopping old ppt-service $OLD_PPT..."
    docker stop "$OLD_PPT" > /dev/null 2>&1
    docker rm "$OLD_PPT" > /dev/null 2>&1
    log_info "Old ppt-service removed"
fi

# -- Step 11: Commit accepted rollback receipt ------------------------------
release_commit_accepted "$ROLLBACK_TAG" "$ATTEMPT_DIGEST_FILE"
mkdir -p logs
ROLLBACK_TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')
echo "[$ROLLBACK_TIMESTAMP] ROLLBACK tag=$IMAGE_TAG digests=$(tr '\n' ' ' < "$ATTEMPT_DIGEST_FILE")" >> logs/deploy-history.log
log_info "Accepted rollback receipt committed for $ROLLBACK_TAG"

# -- Done -------------------------------------------------------------------
log_info "Rollback complete! Now running IMAGE_TAG=$ROLLBACK_TAG"
exit 0
