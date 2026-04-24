#!/bin/sh
set -eu

# ---------------------------------------------------------------------------
# Per-build image size budget check (POSIX sh)
# ---------------------------------------------------------------------------
# To bypass for a known-legitimate size bump: raise the budget in BUDGETS
# below in the same MR as the change that increased the image size. This
# keeps the bump reviewable. Never silence this check with `|| true` in CI.
# ---------------------------------------------------------------------------
# Fails the CI build if any service image exceeds its size budget.
# Runs after images are built and pushed, while they are still present
# locally on the builder (so `docker image inspect` works without a pull).
#
# Budgets are in MiB, chosen with ~20% headroom above current production
# image sizes as of 2026-04-24. Reassess if legitimate growth requires a
# bump — don't silently raise a budget to make a failing build pass.
#
# Keys are REGISTRY IMAGE PATHS, not compose service names: the worker
# is pushed to ${CI_REGISTRY_IMAGE}/worker, not /bni-worker.
#
# POSIX-sh (not bash): GitLab CI's docker-in-docker build image is Alpine
# and does not ship bash. Using `sh` keeps this script runnable from the
# stock `docker:latest` runner image without an extra `apk add bash`.
# ---------------------------------------------------------------------------

: "${CI_REGISTRY_IMAGE:?CI_REGISTRY_IMAGE must be set}"
: "${CI_COMMIT_SHORT_SHA:?CI_COMMIT_SHORT_SHA must be set}"

# Space-separated `svc:budget_mb` pairs. Edit here to add/adjust budgets.
BUDGETS="app:1200 ppt-service:1200 worker:4000"

exit_code=0
for pair in $BUDGETS; do
    svc=${pair%:*}
    budget=${pair#*:}
    image="${CI_REGISTRY_IMAGE}/${svc}:${CI_COMMIT_SHORT_SHA}"
    size_mb=$(docker image inspect "$image" --format '{{.Size}}' \
        | awk '{print int($1/1024/1024)}')
    if [ "$size_mb" -gt "$budget" ]; then
        echo "FAIL: $svc is ${size_mb}MB, exceeds budget ${budget}MB"
        exit_code=1
    else
        echo "OK:   $svc is ${size_mb}MB (budget ${budget}MB)"
    fi
done

exit "$exit_code"
