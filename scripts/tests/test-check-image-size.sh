#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# Unit tests for scripts/ci/check-image-size.sh
# Run: bash scripts/tests/test-check-image-size.sh
# ---------------------------------------------------------------------------
#
# Strategy: PATH-shim `docker` to return a chosen image size for each
# image, then assert the script exits 0 when all images are under budget
# and exits non-zero when any image exceeds it.
#
# Budgets (MiB) per script under test: app=1200 ppt-service=1200 worker=4000

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
CHECK="$REPO_ROOT/scripts/ci/check-image-size.sh"

FAILS=0
TESTS=0
pass() { TESTS=$((TESTS+1)); echo "  ok  - $1"; }
fail() { TESTS=$((TESTS+1)); FAILS=$((FAILS+1)); echo "  FAIL - $1"; }

# Helper: spin a sandbox PATH shim where `docker image inspect` returns a
# configurable bytes value per-image-path. MOCK_SIZE_* env vars in the
# form MOCK_SIZE_<svc>=<bytes> drive the response.
make_sandbox() {
    local dir
    dir="$(mktemp -d)"
    cat > "$dir/docker" <<'MOCK'
#!/usr/bin/env bash
# Expect: `docker image inspect <ref> --format '{{.Size}}'`
if [[ "$1" == "image" && "$2" == "inspect" ]]; then
    ref="$3"
    # Extract path between CI_REGISTRY_IMAGE/ and :TAG
    # e.g. registry.example.com/worker:GOODTAG -> worker
    # Strip everything up to the last '/', then drop the :tag suffix.
    svc="${ref##*/}"
    svc="${svc%%:*}"
    var="MOCK_SIZE_${svc//-/_}"
    size="${!var:-0}"
    echo "$size"
    exit 0
fi
exit 0
MOCK
    chmod +x "$dir/docker"
    echo "$dir"
}

# ---------------------------------------------------------------------------
# Test 1: passes when every image is under budget
# ---------------------------------------------------------------------------
(
    BIN="$(make_sandbox)"
    trap 'rm -rf "$BIN"' EXIT
    export PATH="$BIN:$PATH"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export CI_COMMIT_SHORT_SHA="abc1234"
    # 500 MiB -> well under 1200/4000 budgets
    export MOCK_SIZE_app=$((500 * 1024 * 1024))
    export MOCK_SIZE_ppt_service=$((500 * 1024 * 1024))
    export MOCK_SIZE_worker=$((2000 * 1024 * 1024))
    bash "$CHECK" > /dev/null
) && pass "check-image-size: passes when all sizes under budget" \
  || fail "check-image-size: passes when all sizes under budget"

# ---------------------------------------------------------------------------
# Test 2: fails when one image exceeds its budget
# ---------------------------------------------------------------------------
(
    BIN="$(make_sandbox)"
    trap 'rm -rf "$BIN"' EXIT
    export PATH="$BIN:$PATH"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export CI_COMMIT_SHORT_SHA="abc1234"
    export MOCK_SIZE_app=$((500 * 1024 * 1024))
    export MOCK_SIZE_ppt_service=$((500 * 1024 * 1024))
    # 5000 MiB worker -> blows 4000 MiB budget
    export MOCK_SIZE_worker=$((5000 * 1024 * 1024))
    set +e
    bash "$CHECK" > /dev/null 2>&1
    rc=$?
    set -e
    [[ $rc -ne 0 ]]
) && pass "check-image-size: fails when an image exceeds budget" \
  || fail "check-image-size: fails when an image exceeds budget"

# ---------------------------------------------------------------------------
# Test 3: fails when app exceeds even if worker is fine
# ---------------------------------------------------------------------------
(
    BIN="$(make_sandbox)"
    trap 'rm -rf "$BIN"' EXIT
    export PATH="$BIN:$PATH"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export CI_COMMIT_SHORT_SHA="abc1234"
    # 1500 MiB app -> blows 1200 MiB budget
    export MOCK_SIZE_app=$((1500 * 1024 * 1024))
    export MOCK_SIZE_ppt_service=$((500 * 1024 * 1024))
    export MOCK_SIZE_worker=$((2000 * 1024 * 1024))
    set +e
    bash "$CHECK" > /dev/null 2>&1
    rc=$?
    set -e
    [[ $rc -ne 0 ]]
) && pass "check-image-size: fails when app exceeds its budget" \
  || fail "check-image-size: fails when app exceeds its budget"

# ---------------------------------------------------------------------------
# Test 4: error-exits when required env var is missing
# ---------------------------------------------------------------------------
(
    BIN="$(make_sandbox)"
    trap 'rm -rf "$BIN"' EXIT
    export PATH="$BIN:$PATH"
    unset CI_REGISTRY_IMAGE CI_COMMIT_SHORT_SHA || true
    set +e
    bash "$CHECK" > /dev/null 2>&1
    rc=$?
    set -e
    [[ $rc -ne 0 ]]
) && pass "check-image-size: errors when CI_REGISTRY_IMAGE unset" \
  || fail "check-image-size: errors when CI_REGISTRY_IMAGE unset"

echo
echo "Ran $TESTS tests, $FAILS failures"
[[ $FAILS -eq 0 ]]
