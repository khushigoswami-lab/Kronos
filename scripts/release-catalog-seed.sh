#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

log_info() { printf '[release-seed] %s\n' "$*"; }
log_warn() { printf '[release-seed] warning: %s\n' "$*" >&2; }
log_error() { printf '[release-seed] error: %s\n' "$*" >&2; }
# shellcheck disable=SC1091
source "$SCRIPT_DIR/lib/release-safety.sh"

: "${CI_REGISTRY_IMAGE:?CI_REGISTRY_IMAGE is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
release_lock_acquire

COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
docker compose $COMPOSE_FILES run --rm --no-deps app node prisma/seed-modules.cjs
