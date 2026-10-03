#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# Zero-Downtime Deploy Script for BNI TLR Tracker
# Runs on the app VM at /home/bni/bni-tlr
# Usage: ./scripts/deploy-zero-downtime.sh <IMAGE_TAG>
# Exit codes: 0 = success, 1 = failed + rolled back, 2 = rollback also failed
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

# -- Compose service name -> registry image path segment --------------------
# Compose service names don't always match the image path in the registry.
# `bni-worker` is published as `${CI_REGISTRY_IMAGE}/worker:<tag>` (see
# .gitlab-ci.yml build job and docker-compose.prod.yml). Any place that
# constructs an expected image reference from a service name MUST go through
# this map, otherwise the pull/assert checks will false-alarm on bni-worker.
declare -A SVC_IMAGE=( [app]=app [ppt-service]=ppt-service [bni-worker]=worker )

# -- Local image rotation ---------------------------------------------------
# Keep three immutable deploy tags per service for quick rollback. Mutable
# aliases and genuine semver releases are protected; commit SHAs are rotated
# even when they begin with a digit (for example 976bd9ab).
rotate_service_images() {
    local svc="$1"
    local repo="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}"
    local -a candidates=()
    local -a removals=()
    local current_tag previous_tag tag ref
    local -A protected_refs=()

    # The accepted receipt is authoritative while this deploy holds the host
    # lock. Keep both rollback-floor tags even when a cached image makes their
    # CreatedAt older than the three ordinary retained candidates.
    current_tag="$(release_current_tag 2>/dev/null || true)"
    previous_tag="$(release_previous_tag 2>/dev/null || true)"
    for tag in "$current_tag" "$previous_tag"; do
        [[ -n "$tag" ]] && protected_refs["${repo}:${tag}"]=1
    done

    mapfile -t candidates < <(
        docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedAt}}' \
            | awk -v repo="$repo" '
                index($1, repo ":") != 1 { next }
                {
                    tag = substr($1, length(repo) + 2)
                    if (tag ~ /^(latest|next-latest|prod|staging|buildcache)$/) next
                    if (tag ~ /^v?[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$/) next
                    print $0
                }
            ' \
            | sort -rk2,3 -s
    )

    if (( ${#candidates[@]} <= 3 )); then
        log_info "$svc image rotation: ${#candidates[@]} immutable tag(s), nothing to remove"
        return 0
    fi

    local i
    for ((i = 3; i < ${#candidates[@]}; i++)); do
        ref="${candidates[$i]%%$'\t'*}"
        if [[ "${protected_refs[$ref]:-}" == "1" ]]; then
            log_info "$svc image rotation: retaining accepted rollback-floor ref $ref"
            continue
        fi
        removals+=("$ref")
    done

    if (( ${#removals[@]} == 0 )); then
        log_info "$svc image rotation: all old candidates are protected rollback-floor refs"
        return 0
    fi

    if ! docker rmi -f "${removals[@]}"; then
        log_warn "$svc image rotation failed while removing ${#removals[@]} old tag(s)"
        return 1
    fi

    log_info "$svc image rotation: kept 3 immutable tag(s), removed ${#removals[@]}"
    return 0
}

# -- Oldest-container picker -------------------------------------------------
# `docker compose ps -q <svc>` in v2 does NOT guarantee creation-time order.
# `head -1` was picking the new container on ppt-service 2026-04-24, which
# stopped the new sha during scale-and-swap and triggered a rollback every
# deploy. Sort by .Created ascending and return the oldest container ID.
# Used by: assert_service_image (running-image inspect), app swap, ppt-service
# swap. bni-worker uses restart-only and has no picker.
oldest_container_id() {
    local svc="$1"
    local ids
    # shellcheck disable=SC2086
    ids=$(docker compose $COMPOSE_FILES ps -q "$svc")
    if [[ -z "$ids" ]]; then
        return 0
    fi
    # Fast path: only one container — no sort needed, return it directly.
    local count
    count=$(echo "$ids" | wc -l)
    if [[ "$count" -eq 1 ]]; then
        echo "$ids"
        return 0
    fi
    # One `docker inspect` call with all IDs, format each as
    # "<createdISO> <id>", then plain `sort` on the ISO timestamp puts
    # oldest first. awk prints just the ID.
    echo "$ids" | xargs -r docker inspect --format '{{.Created}} {{.Id}}' \
        | sort \
        | head -1 \
        | awk '{print $2}'
}

# -- Post-swap image assertion helper ---------------------------------------
# `docker compose pull` exits 0 even on per-image failures, and
# `--no-recreate` will happily keep the old container if the new image is
# missing locally. This check is the authoritative "did the swap actually
# land the new sha" signal. Caller should treat non-zero as deploy failure.
assert_service_image() {
    local svc="$1"
    local oldest_ctr
    local expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
    local expected_image_id="${PULLED_IMAGE_IDS[$svc]:-}"
    oldest_ctr=$(oldest_container_id "$svc")
    if [[ -z "$oldest_ctr" ]]; then
        log_error "$svc has no running containers — cannot assert image"
        return 1
    fi
    if [[ -z "$expected_image_id" ]]; then
        log_error "$svc has no captured immutable candidate image ID"
        return 1
    fi
    release_assert_container_image "$oldest_ctr" "$expected" "$expected_image_id" || return 1
    log_info "$svc confirmed running $expected ($expected_image_id)"
}

# The newest replica is the one just created by a scale-and-swap. It must
# carry the requested image before an accepted replica can be drained.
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

# -- Rollback trampoline ----------------------------------------------------
# Shared exit path for any post-swap integrity failure (image mismatch or
# smoke-test failure). Runs rollback.sh against .last-deploy-tag.prev and
# exits 1 (rolled back) or 2 (rollback also failed). Callers use `exit` to
# hand off — this function does not return.
rollback_and_exit() {
    local reason="$1"
    log_error "$reason"
    local accepted_tag
    accepted_tag="$(release_current_tag 2>/dev/null || true)"
    if [[ -n "$accepted_tag" ]]; then
        log_warn "Initiating rollback to accepted tag $accepted_tag..."
        if ./scripts/rollback.sh "$accepted_tag"; then
            log_error "Deploy failed — rolled back to accepted tag $accepted_tag"
            exit 1
        else
            log_error "Deploy failed AND rollback failed!"
            exit 2
        fi
    else
        log_error "Deploy failed and no accepted tag is available for rollback!"
        exit 2
    fi
}

# -- Smoke-test URL builder -------------------------------------------------
# Returns the health-check URL for smoke tests. Honors $PUBLIC_HOSTNAME so the
# same deploy script works on both VMs during blue/green migration:
# - unset (current prod) → https://kronos.letsdoitsmartly.com/api/health
# - PUBLIC_HOSTNAME=bni.letsdoitsmartly.com (new VM) → bni URL
# Set PUBLIC_HOSTNAME in each VM's .env.docker; it must match NEXTAUTH_URL.
get_smoke_url() {
    echo "https://${PUBLIC_HOSTNAME:-kronos.letsdoitsmartly.com}/api/health"
}

# -- Pre-deploy free-space gate ---------------------------------------------
# Refuses to deploy when root partition is > 80% full. Converts silent
# disk-full outages (Postgres PANICs on WAL checkpoint, app stuck 503)
# into a loud pipeline failure where ops can see it immediately.
#
# Bypass with FORCE_DEPLOY=1 for the rare case where this is a known-safe
# deploy that absolutely must ship before cleanup.
check_free_space() {
    local pct
    pct=$(df --output=pcent / | tail -1 | tr -d ' %' || echo '?')
    log_info "Pre-deploy disk check: root partition is ${pct}% full"

    if ! [[ "$pct" =~ ^[0-9]+$ ]]; then
        log_warn "Could not parse df output — skipping free-space gate"
        return 0
    fi

    if (( pct >= 80 )); then
        if [[ "${FORCE_DEPLOY:-}" == "1" ]]; then
            log_warn "Disk is ${pct}% full — proceeding because FORCE_DEPLOY=1"
            return 0
        fi
        log_warn "Disk is ${pct}% full (threshold 80%) — running docker cleanup before deploy"
        if [[ -f "./scripts/deploy/docker-cleanup.sh" ]]; then
            bash ./scripts/deploy/docker-cleanup.sh || log_warn "docker-cleanup returned non-zero (continuing to re-check)"
        else
            log_warn "docker-cleanup.sh not found — cannot auto-clean"
        fi
        pct=$(df --output=pcent / | tail -1 | tr -d ' %' || echo '?')
        log_info "Post-cleanup disk check: root partition is ${pct}% full"
        if [[ "$pct" =~ ^[0-9]+$ ]] && (( pct >= 80 )); then
            log_error "Disk is still ${pct}% full after cleanup (threshold 80%). Aborting deploy."
            log_error "Manual VM cleanup required before retrying."
            exit 1
        fi
        return 0
    fi
}

# -- Step 1: Validate IMAGE_TAG argument ------------------------------------
IMAGE_TAG="${1:-}"
if [[ -z "$IMAGE_TAG" ]]; then
    log_error "IMAGE_TAG is required as the first argument."
    echo "Usage: $0 <IMAGE_TAG>"
    exit 1
fi
log_info "Starting zero-downtime deploy with IMAGE_TAG=$IMAGE_TAG"

# -- Step 2: Compose files --------------------------------------------------
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
log_info "Using compose files: $COMPOSE_FILES"

# -- Step 3: Assert preservation floor before any sensitive release action --
# The accepted release receipt is advanced only after app/PPT image identity
# and smoke checks pass.  A failed backup, pull, migration, or readiness gate
# therefore leaves rollback pointed at the currently serving release.
release_lock_acquire
if ! release_assert_preservation_floor HEAD; then
    exit 1
fi
# A compatible checkout does not establish the age of the image being pulled.
# While the host floor is active, only immutable Git commit tags are accepted.
if [[ -e "$PROJECT_DIR/.preservation-release-floor" || -L "$PROJECT_DIR/.preservation-release-floor" ]]; then
    if [[ ! "$IMAGE_TAG" =~ ^[0-9a-f]{8,40}$ ]]; then
        log_error "preservation release floor requires an immutable commit image tag"
        exit 1
    fi
    if ! IMAGE_COMMIT="$(git rev-parse --verify --end-of-options "${IMAGE_TAG}^{commit}" 2>/dev/null)" \
        || [[ "$IMAGE_COMMIT" != "$IMAGE_TAG"* ]]; then
        log_error "preservation image tag cannot be resolved to its matching commit"
        exit 1
    fi
    if ! release_assert_preservation_floor "$IMAGE_COMMIT"; then
        exit 1
    fi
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

# -- Defaults for DB credentials --------------------------------------------
DB_USER="${DB_USER:-bni_user}"
DB_NAME="${DB_NAME:-bni_tlr}"

# -- Step 5: Record intent without changing accepted release state ----------
release_record_attempt "$IMAGE_TAG" started
check_free_space

# -- Step 6: Create DB backup ----------------------------------------------
log_info "Creating pre-migration database backup..."
mkdir -p backups
BACKUP_FILE="backups/pre-migrate-$(date '+%Y%m%d-%H%M%S').sql"
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES exec -T db pg_dump -U "$DB_USER" "$DB_NAME" > "$BACKUP_FILE"
log_info "Database backup saved to $BACKUP_FILE"

# -- Step 6: Docker login (only if CI_REGISTRY is set) ---------------------
if [[ -n "${CI_REGISTRY:-}" ]]; then
    log_info "Logging in to container registry at $CI_REGISTRY..."
    echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
    log_info "Registry login successful"
else
    log_warn "CI_REGISTRY not set — skipping docker login (manual deploy mode)"
fi

# -- Step 7: Pull new images -----------------------------------------------
# `docker compose pull svc1 svc2 svc3` exits 0 even if one image's pull
# fails or is auth-denied, so a bulk pull under `set -euo pipefail` does not
# fail the deploy. Pull per-service and verify each image is actually
# present locally before continuing, otherwise the swap below will silently
# keep the old sha.
log_info "Pulling new images..."
export IMAGE_TAG
declare -A PULLED_IMAGE_IDS=()
for svc in app ppt-service bni-worker; do
    # shellcheck disable=SC2086
    docker compose $COMPOSE_FILES pull "$svc" || {
        log_error "Pull failed for $svc"
        exit 1
    }
    expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
    if ! docker image inspect "$expected" >/dev/null 2>&1; then
        log_error "Image $expected not present after pull — deploy aborted"
        exit 1
    fi
    image_id="$(docker image inspect --format '{{.Id}}' "$expected" 2>/dev/null || true)"
    if [[ -z "$image_id" || "$image_id" == "<no value>" ]]; then
        log_error "Image $expected has no immutable local image ID after pull — deploy aborted"
        exit 1
    fi
    PULLED_IMAGE_IDS[$svc]="$image_id"
    log_info "Verified $expected is locally present as $image_id"
done
log_info "Images pulled successfully"

# -- Step 7.1: Record candidate image digests for the attempt ---------------
log_info "Recording immutable candidate image digests..."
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
log_info "Recorded candidate image digests: $(tr '\n' ' ' < "$ATTEMPT_DIGEST_FILE")"

# -- Step 8: Run Prisma migrations ------------------------------------------
log_info "Running Prisma migrations via temp container..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES run --rm --no-deps app npx prisma migrate deploy
log_info "Prisma migrations complete"

# -- Step 9: Rolling update app (true zero-downtime via scale) ---------------
# Remove stopped/exited app containers first — they occupy name slots and
# cause a Conflict error when compose tries to scale to 2. Running containers
# are unaffected; docker compose rm skips them.
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES rm --force app 2>/dev/null || true
log_info "Scaling app to 2 instances (old + new)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --scale app=2 --no-recreate app
log_info "Waiting for new app container to become healthy..."

# Wait for the new container to pass its health check
NEW_HEALTHY=false
for attempt in $(seq 1 60); do
    # Count healthy app containers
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
    release_record_attempt "$IMAGE_TAG" app-readiness-failed
    log_error "New app container not healthy after 60s; preserving accepted replica"
    exit 1
fi

if ! assert_new_service_image app; then
    release_record_attempt "$IMAGE_TAG" app-image-identity-failed
    log_error "New app image identity failed; preserving accepted replica"
    exit 1
fi

# Keep the accepted app replica in service until the complete app/PPT pair is
# verified and the smoke gate passes. A PPT failure must not take down a
# healthy accepted app merely because its replacement started.
OLD_CONTAINER=$(oldest_container_id app)

# -- Step 10: Rolling update ppt-service (same scale pattern) ----------------
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES rm --force ppt-service 2>/dev/null || true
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
    release_record_attempt "$IMAGE_TAG" ppt-readiness-failed
    log_error "ppt-service replacement readiness failed; preserving accepted app/PPT pair"
    exit 1
fi

if ! assert_new_service_image ppt-service; then
    release_record_attempt "$IMAGE_TAG" ppt-image-identity-failed
    log_error "ppt-service replacement image identity failed; preserving accepted app/PPT pair"
    exit 1
fi

OLD_PPT=$(oldest_container_id ppt-service)

# -- Step 11: Graceful restart worker ---------------------------------------
log_info "Restarting bni-worker (SIGTERM -> graceful shutdown -> new start)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps bni-worker
log_info "bni-worker restarted"

if ! assert_service_image bni-worker; then
    release_record_attempt "$IMAGE_TAG" worker-image-identity-failed
    log_error "bni-worker image identity failed; preserving accepted app/PPT pair"
    exit 1
fi

# -- Step 12: Smoke test ----------------------------------------------------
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

# -- Step 13: Rollback if smoke test failed ---------------------------------
if [[ "$SMOKE_OK" != "true" ]]; then
    release_record_attempt "$IMAGE_TAG" smoke-failed
    log_error "Smoke test failed after 5 attempts; preserving accepted app/PPT pair"
    exit 1
fi

# Both replacements are healthy, exactly identified, and smoke-tested. Only
# now drain the old pair, one service at a time.
if [[ -n "$OLD_CONTAINER" ]]; then
    log_info "Stopping old app container $OLD_CONTAINER..."
    docker stop "$OLD_CONTAINER" > /dev/null 2>&1
    docker rm "$OLD_CONTAINER" > /dev/null 2>&1
    log_info "Old app container removed — traffic now served by new container only"
fi
assert_service_image app || rollback_and_exit "app post-swap image assertion failed"

if [[ -n "$OLD_PPT" ]]; then
    log_info "Stopping old ppt-service container $OLD_PPT..."
    docker stop "$OLD_PPT" > /dev/null 2>&1
    docker rm "$OLD_PPT" > /dev/null 2>&1
    log_info "Old ppt-service removed"
fi
assert_service_image ppt-service || rollback_and_exit "ppt-service post-swap image assertion failed"

# -- Step 13.1: Commit the accepted release receipt ------------------------
release_commit_accepted "$IMAGE_TAG" "$ATTEMPT_DIGEST_FILE"
mkdir -p logs
DEPLOY_TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')
echo "[$DEPLOY_TIMESTAMP] DEPLOY tag=$IMAGE_TAG digests=$(tr '\n' ' ' < "$ATTEMPT_DIGEST_FILE")" >> logs/deploy-history.log
log_info "Accepted release receipt committed for IMAGE_TAG=$IMAGE_TAG"

# -- Step 14: Clean up old images ------------------------------------------
log_info "Pruning unused Docker images..."
docker image prune -f || log_warn "Image prune failed after acceptance; manual cleanup is required"
log_info "Image cleanup complete"

# Count-based per-service rotation: keep the 3 most-recent locally-tagged
# images per service, remove older ones. Pairs with `docker image prune`
# (which only removes dangling layers) to stop slow accumulation of old
# SHA-tagged images across deploys — the 2026-04-17 disk-full root cause.
#
# The `:latest` tag is preserved so `--cache-from` builds and any
# fallback tooling keep working. Rollback further back than 3 deploys
# re-pulls from the registry (rollback.sh already does this), so the
# only cost is an extra pull on old rollbacks — acceptable trade.
#
# Uses SVC_IMAGE (declared at top) to translate compose service names
# to registry image paths (bni-worker -> worker).
ROTATION_FAILED=0
for svc in app ppt-service bni-worker; do
    if ! rotate_service_images "$svc"; then
        ROTATION_FAILED=1
    fi
done
if (( ROTATION_FAILED )); then
    log_warn "Image rotation incomplete; deploy remains healthy but disk cleanup needs attention"
else
    log_info "Image rotation complete: kept last 3 immutable tags per service (protected mutable aliases and semver)"
fi

# -- Step 15: Keep only last 10 backups ------------------------------------
log_info "Cleaning up old backups (keeping last 10)..."
BACKUP_COUNT=$(ls -1t backups/pre-migrate-*.sql 2>/dev/null | wc -l)
if [[ "$BACKUP_COUNT" -gt 10 ]]; then
    ls -1t backups/pre-migrate-*.sql | tail -n +"11" | xargs rm -f
    log_info "Removed $((BACKUP_COUNT - 10)) old backup(s)"
else
    log_info "Only $BACKUP_COUNT backup(s) present — nothing to clean"
fi

# -- Done -------------------------------------------------------------------
log_info "Zero-downtime deploy complete! IMAGE_TAG=$IMAGE_TAG"
exit 0
