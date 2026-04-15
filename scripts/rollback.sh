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

# -- Step 1: Determine rollback tag -----------------------------------------
ROLLBACK_TAG="${1:-}"
if [[ -z "$ROLLBACK_TAG" ]]; then
    if [[ -f .last-deploy-tag.prev ]]; then
        ROLLBACK_TAG="$(cat .last-deploy-tag.prev)"
        log_info "No tag argument provided — using previous deploy tag from .last-deploy-tag.prev"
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

# -- Step 2: Compose files --------------------------------------------------
COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
log_info "Using compose files: $COMPOSE_FILES"

# -- Step 3: Source production secrets --------------------------------------
if [[ -f .env.production ]]; then
    log_info "Sourcing .env.production"
    set -a
    # shellcheck disable=SC1091
    source .env.production
    set +a
else
    log_warn ".env.production not found — relying on environment variables"
fi

# -- Step 4: Export IMAGE_TAG -----------------------------------------------
export IMAGE_TAG="$ROLLBACK_TAG"
log_info "Exported IMAGE_TAG=$IMAGE_TAG"

# -- Step 5: Docker login (only if CI_REGISTRY is set) ---------------------
if [[ -n "${CI_REGISTRY:-}" ]]; then
    log_info "Logging in to container registry at $CI_REGISTRY..."
    echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
    log_info "Registry login successful"
else
    log_warn "CI_REGISTRY not set — skipping docker login (manual deploy mode)"
fi

# -- Step 6: Pull previous images ------------------------------------------
log_info "Pulling images for tag $IMAGE_TAG..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES pull app ppt-service bni-worker
log_info "Images pulled successfully"

# -- Step 7: Rolling restart app --------------------------------------------
log_info "Rolling back app container..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --wait app
log_info "App container rolled back and healthy"

# -- Step 8: Rolling restart ppt-service ------------------------------------
log_info "Rolling back ppt-service container..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --wait ppt-service
log_info "ppt-service container rolled back and healthy"

# -- Step 9: Graceful restart worker ----------------------------------------
log_info "Rolling back bni-worker (SIGTERM -> graceful shutdown -> new start)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps bni-worker
log_info "bni-worker rolled back"

# -- Step 10: Smoke test ----------------------------------------------------
log_info "Running smoke test against https://kronos.letsdoitsmartly.com/api/health..."
SMOKE_OK=false
for i in $(seq 1 5); do
    if curl -sf https://kronos.letsdoitsmartly.com/api/health > /dev/null 2>&1; then
        SMOKE_OK=true
        log_info "Smoke test passed on attempt $i"
        break
    fi
    log_warn "Smoke test attempt $i/5 failed — retrying in 5s..."
    sleep 5
done

if [[ "$SMOKE_OK" != "true" ]]; then
    log_error "Smoke test failed after 5 attempts! Rollback may not be healthy."
    exit 1
fi

# -- Step 11: Update deploy tag file ----------------------------------------
echo "$ROLLBACK_TAG" > .last-deploy-tag
log_info "Updated .last-deploy-tag to $ROLLBACK_TAG"

# -- Done -------------------------------------------------------------------
log_info "Rollback complete! Now running IMAGE_TAG=$ROLLBACK_TAG"
exit 0
