#!/usr/bin/env bash
set -euo pipefail

# Runs on a managed deployment host. CI passes the exact pipeline SHA and
# image tag; this script locks and pins the checkout before deployment.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

log_info() { printf '[remote-release] %s\n' "$*"; }
log_warn() { printf '[remote-release] warning: %s\n' "$*" >&2; }
log_error() { printf '[remote-release] error: %s\n' "$*" >&2; }
# shellcheck disable=SC1091
source "$SCRIPT_DIR/lib/release-safety.sh"

: "${EXPECTED_COMMIT_SHA:?EXPECTED_COMMIT_SHA is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${CI_REGISTRY_IMAGE:?CI_REGISTRY_IMAGE is required}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-next}"

if [[ "$EXPECTED_COMMIT_SHA" != "${IMAGE_TAG}"* ]]; then
    echo "IMAGE_TAG=$IMAGE_TAG is not a prefix of EXPECTED_COMMIT_SHA" >&2
    exit 1
fi

# The lock deliberately starts before checkout mutation. The lock FD remains
# inherited by deploy-zero-downtime.sh, so its release state and worktree
# cannot be replaced underneath a concurrent deploy, rollback, seed, or disk
# cleanup. The stdin bootstrap sets RELEASE_CHECKOUT_PINNED after it has
# already locked and verified the exact checkout on hosts missing this script.
release_lock_acquire

if [[ "${RELEASE_CHECKOUT_PINNED:-}" != "1" ]]; then
    if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
        echo "tracked checkout is dirty; refusing reset until it is preserved and reviewed" >&2
        exit 1
    fi
    git fetch gitlab "$DEPLOY_BRANCH"
    git cat-file -e "${EXPECTED_COMMIT_SHA}^{commit}"
    git reset --hard "$EXPECTED_COMMIT_SHA"
    # Do not run git clean here: accepted/attempt receipts and .release.lock
    # are deliberate untracked operational state, not source-tree debris.
fi

checked_out_sha="$(git rev-parse HEAD)"
if [[ "$checked_out_sha" != "$EXPECTED_COMMIT_SHA" ]]; then
    echo "checkout is $checked_out_sha; expected $EXPECTED_COMMIT_SHA" >&2
    exit 1
fi

if ! bash scripts/deploy/docker-cleanup.sh; then
    echo "optional docker cleanup failed; continuing with the pinned deployment" >&2
fi

exec env \
    CI_REGISTRY="${CI_REGISTRY:-}" \
    CI_REGISTRY_USER="${CI_REGISTRY_USER:-}" \
    CI_REGISTRY_PASSWORD="${CI_REGISTRY_PASSWORD:-}" \
    CI_REGISTRY_IMAGE="$CI_REGISTRY_IMAGE" \
    IMAGE_TAG="$IMAGE_TAG" \
    DEPLOY_USER="${DEPLOY_USER:-}" \
    DEPLOY_HOST="${DEPLOY_HOST:-}" \
    PUBLIC_HOSTNAME="${PUBLIC_HOSTNAME:-}" \
    ./scripts/deploy-zero-downtime.sh "$IMAGE_TAG"
