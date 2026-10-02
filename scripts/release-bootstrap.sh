#!/usr/bin/env bash
# This file is streamed over SSH stdin by CI.  It intentionally uses only
# Bash, git, and flock because a serving host can predate all release helpers.
set -euo pipefail

log_info() { printf '[release-bootstrap] %s\n' "$*"; }
log_error() { printf '[release-bootstrap] error: %s\n' "$*" >&2; }

: "${EXPECTED_COMMIT_SHA:?EXPECTED_COMMIT_SHA is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${CI_REGISTRY_IMAGE:?CI_REGISTRY_IMAGE is required}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-next}"
PROJECT_DIR="${PROJECT_DIR:-$PWD}"

if [[ "$EXPECTED_COMMIT_SHA" != "${IMAGE_TAG}"* ]]; then
    log_error "IMAGE_TAG=$IMAGE_TAG is not a prefix of EXPECTED_COMMIT_SHA"
    exit 1
fi

cd "$PROJECT_DIR"
if ! command -v flock >/dev/null 2>&1; then
    log_error "flock is required for release serialization but is not available"
    exit 1
fi

# Open rather than replace the lock path so an accepted host's lock inode
# remains stable while this initial checkout is serialized.
exec 9>>"$PROJECT_DIR/.release.lock"
if ! flock -n 9; then
    log_error "another deploy, rollback, catalog seed, or cleanup owns $PROJECT_DIR/.release.lock"
    exit 1
fi
export RELEASE_LOCK_HELD=1

# A tracked modification is operator-owned state.  Do not hard-reset it just
# because a pipeline asks for a checkout.  Untracked release receipts and the
# live lock remain outside this check and are preserved by avoiding git clean.
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    log_error "tracked checkout is dirty; refusing reset until it is preserved and reviewed"
    exit 1
fi

git fetch gitlab "$DEPLOY_BRANCH"
git cat-file -e "${EXPECTED_COMMIT_SHA}^{commit}"
git reset --hard "$EXPECTED_COMMIT_SHA"

checked_out_sha="$(git rev-parse HEAD)"
if [[ "$checked_out_sha" != "$EXPECTED_COMMIT_SHA" ]]; then
    log_error "checkout is $checked_out_sha; expected $EXPECTED_COMMIT_SHA"
    exit 1
fi

# The next exec uses files from the pinned checkout, never an old helper on
# the host.  The inherited lock keeps the hand-off and deployment serialized.
if [[ ! -x scripts/deploy-next-remote.sh || ! -f scripts/lib/release-safety.sh ]]; then
    log_error "pinned checkout is missing release helper files"
    exit 1
fi

exec env \
    RELEASE_LOCK_HELD=1 \
    RELEASE_CHECKOUT_PINNED=1 \
    EXPECTED_COMMIT_SHA="$EXPECTED_COMMIT_SHA" \
    IMAGE_TAG="$IMAGE_TAG" \
    DEPLOY_BRANCH="$DEPLOY_BRANCH" \
    CI_REGISTRY="${CI_REGISTRY:-}" \
    CI_REGISTRY_USER="${CI_REGISTRY_USER:-}" \
    CI_REGISTRY_PASSWORD="${CI_REGISTRY_PASSWORD:-}" \
    CI_REGISTRY_IMAGE="$CI_REGISTRY_IMAGE" \
    DEPLOY_USER="${DEPLOY_USER:-}" \
    DEPLOY_HOST="${DEPLOY_HOST:-}" \
    PUBLIC_HOSTNAME="${PUBLIC_HOSTNAME:-}" \
    ./scripts/deploy-next-remote.sh
