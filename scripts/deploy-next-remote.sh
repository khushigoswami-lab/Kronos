#!/usr/bin/env bash
set -euo pipefail

# Runs on the staging host.  CI passes the exact pipeline SHA and image tag;
# this script refuses a stale checkout before invoking the deploy script.

: "${EXPECTED_COMMIT_SHA:?EXPECTED_COMMIT_SHA is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${CI_REGISTRY_IMAGE:?CI_REGISTRY_IMAGE is required}"

if [[ "$EXPECTED_COMMIT_SHA" != "${IMAGE_TAG}"* ]]; then
    echo "IMAGE_TAG=$IMAGE_TAG is not a prefix of EXPECTED_COMMIT_SHA" >&2
    exit 1
fi

git fetch gitlab next
git reset --hard "$EXPECTED_COMMIT_SHA"
git clean -fd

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
