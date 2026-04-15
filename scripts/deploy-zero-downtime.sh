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

# -- Defaults for DB credentials --------------------------------------------
DB_USER="${DB_USER:-bni_user}"
DB_NAME="${DB_NAME:-bni_tlr}"

# -- Step 4: Save current IMAGE_TAG for rollback ----------------------------
if [[ -f .last-deploy-tag ]]; then
    cp .last-deploy-tag .last-deploy-tag.prev
    log_info "Saved previous deploy tag to .last-deploy-tag.prev (was: $(cat .last-deploy-tag))"
fi
echo "$IMAGE_TAG" > .last-deploy-tag
log_info "Recorded current deploy tag: $IMAGE_TAG"

# -- Step 5: Create DB backup ----------------------------------------------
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
log_info "Pulling new images..."
export IMAGE_TAG
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES pull app ppt-service bni-worker
log_info "Images pulled successfully"

# -- Step 8: Run Prisma migrations ------------------------------------------
log_info "Running Prisma migrations via temp container..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES run --rm --no-deps app npx prisma migrate deploy
log_info "Prisma migrations complete"

# -- Step 9: Rolling update app ---------------------------------------------
log_info "Updating app container (Traefik retry middleware handles 502s)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --wait app
log_info "App container updated and healthy"

# -- Step 10: Rolling update ppt-service ------------------------------------
log_info "Updating ppt-service container..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps --wait ppt-service
log_info "ppt-service container updated and healthy"

# -- Step 11: Graceful restart worker ---------------------------------------
log_info "Restarting bni-worker (SIGTERM -> graceful shutdown -> new start)..."
# shellcheck disable=SC2086
docker compose $COMPOSE_FILES up -d --no-deps bni-worker
log_info "bni-worker restarted"

# -- Step 12: Smoke test ----------------------------------------------------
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

# -- Step 13: Rollback if smoke test failed ---------------------------------
if [[ "$SMOKE_OK" != "true" ]]; then
    log_error "Smoke test failed after 5 attempts!"
    if [[ -f .last-deploy-tag.prev ]]; then
        PREV_TAG="$(cat .last-deploy-tag.prev)"
        log_warn "Initiating rollback to $PREV_TAG..."
        if ./scripts/rollback.sh "$PREV_TAG"; then
            log_error "Deploy failed — rolled back to $PREV_TAG"
            exit 1
        else
            log_error "Deploy failed AND rollback failed!"
            exit 2
        fi
    else
        log_error "Deploy failed and no previous tag available for rollback!"
        exit 2
    fi
fi

# -- Step 14: Clean up old images ------------------------------------------
log_info "Pruning unused Docker images..."
docker image prune -f
log_info "Image cleanup complete"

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
