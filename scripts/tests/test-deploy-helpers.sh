#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# Unit tests for assert_service_image + per-service pull validation
# Run: bash scripts/tests/test-deploy-helpers.sh
# ---------------------------------------------------------------------------
#
# Why a handwritten test harness instead of bats/shunit2: the repo has no
# existing bash test framework and the surface under test is two small
# pure-bash helpers. Mocking `docker` with a PATH shim keeps the test
# self-contained and runnable on any dev box with bash.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
DEPLOY_SCRIPT="$REPO_ROOT/scripts/deploy-zero-downtime.sh"

FAILS=0
TESTS=0
pass() { TESTS=$((TESTS+1)); echo "  ok  - $1"; }
fail() { TESTS=$((TESTS+1)); FAILS=$((FAILS+1)); echo "  FAIL - $1"; }

# Set up a sandbox with a docker shim on PATH
SANDBOX="$(mktemp -d)"
trap 'rm -rf "$SANDBOX"' EXIT
MOCK_BIN="$SANDBOX/bin"
mkdir -p "$MOCK_BIN"

write_mock_docker() {
    # $1 = scenario; scripts/tests/mock-docker.sh reads $MOCK_SCENARIO
    cat > "$MOCK_BIN/docker" <<'MOCK'
#!/usr/bin/env bash
# Mock docker for assert_service_image + pull tests.
# Scenario is read from $MOCK_SCENARIO:
#   happy            : pull succeeds, image inspect succeeds, ps/inspect return expected sha
#   pull-fail        : `docker compose pull` returns non-zero
#   image-missing    : pull returns 0 but `docker image inspect` fails
#   wrong-sha        : running container reports an old image tag
case "$1 $2" in
    "compose pull"*)
        if [[ "${MOCK_SCENARIO:-}" == "pull-fail" ]]; then
            echo "Error response from daemon: unauthorized" >&2
            exit 1
        fi
        echo "Pulled"
        exit 0
        ;;
esac
case "$1 $2" in
    "compose -f"*)
        # Swallow the -f ... chain, then re-dispatch on the next token
        shift  # drop 'compose'
        while [[ "$1" == "-f" ]]; do shift 2; done
        case "$1" in
            pull)
                if [[ "${MOCK_SCENARIO:-}" == "pull-fail" ]]; then
                    echo "Error response from daemon: unauthorized" >&2
                    exit 1
                fi
                exit 0
                ;;
            ps)
                # Emit a fake container id
                echo "ctr-abc123"
                exit 0
                ;;
        esac
        ;;
    "image inspect")
        if [[ "${MOCK_SCENARIO:-}" == "image-missing" ]]; then
            echo "No such image: $3" >&2
            exit 1
        fi
        exit 0
        ;;
    "inspect --format"*)
        if [[ "${MOCK_SCENARIO:-}" == "wrong-sha" ]]; then
            echo "registry.example.com/app:OLD_TAG"
        else
            echo "registry.example.com/app:GOODTAG"
        fi
        exit 0
        ;;
esac
# Fallback: treat as success
exit 0
MOCK
    chmod +x "$MOCK_BIN/docker"
}

write_mock_docker

# Source only the helpers from the deploy script into a subshell by
# running the first ~70 lines (up to end of rollback_and_exit) and then
# calling assert_service_image directly. Simpler: extract the helpers
# into a test harness.
extract_helpers() {
    # Grab from the assert_service_image line through the end of
    # rollback_and_exit()'s closing brace.
    awk '/^assert_service_image\(\)/,/^}$/' "$DEPLOY_SCRIPT"
}

# ---------------------------------------------------------------------------
# Test 1: assert_service_image succeeds when running sha matches expected
# ---------------------------------------------------------------------------
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=happy
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { echo "ERR: $*" >&2; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    if assert_service_image app; then
        exit 0
    fi
    exit 1
) && pass "assert_service_image: passes when sha matches" \
  || fail "assert_service_image: passes when sha matches"

# ---------------------------------------------------------------------------
# Test 2: assert_service_image fails when running sha differs from expected
# ---------------------------------------------------------------------------
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=wrong-sha
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { :; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    if assert_service_image app; then
        exit 1
    fi
    exit 0
) && pass "assert_service_image: fails when sha mismatches" \
  || fail "assert_service_image: fails when sha mismatches"

# ---------------------------------------------------------------------------
# Test 3: pull-validation loop aborts when `docker image inspect` fails
# ---------------------------------------------------------------------------
# Simulate the exact loop body from the deploy script with mocked docker.
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=image-missing
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    set -euo pipefail
    log_error() { echo "ERR: $*" >&2; }
    log_info()  { :; }
    for svc in app ppt-service bni-worker; do
        # shellcheck disable=SC2086
        docker compose $COMPOSE_FILES pull "$svc" || { log_error "Pull failed for $svc"; exit 1; }
        expected="${CI_REGISTRY_IMAGE}/${svc}:${IMAGE_TAG}"
        if ! docker image inspect "$expected" >/dev/null 2>&1; then
            log_error "Image $expected not present after pull — deploy aborted"
            exit 1
        fi
    done
    # Should not reach here
    exit 99
) && fail "pull-loop: aborts on missing image post-pull" \
  || { rc=$?; if [[ $rc -eq 1 ]]; then pass "pull-loop: aborts on missing image post-pull"; else fail "pull-loop: expected rc=1, got $rc"; fi; }

# ---------------------------------------------------------------------------
# Test 4: pull-validation loop aborts when `docker compose pull` fails
# ---------------------------------------------------------------------------
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=pull-fail
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    set -euo pipefail
    log_error() { echo "ERR: $*" >&2; }
    log_info()  { :; }
    for svc in app ppt-service bni-worker; do
        # shellcheck disable=SC2086
        docker compose $COMPOSE_FILES pull "$svc" || { log_error "Pull failed for $svc"; exit 1; }
    done
    exit 99
) && fail "pull-loop: aborts when docker compose pull fails" \
  || { rc=$?; if [[ $rc -eq 1 ]]; then pass "pull-loop: aborts when docker compose pull fails"; else fail "pull-loop: expected rc=1, got $rc"; fi; }

echo
echo "Ran $TESTS tests, $FAILS failures"
[[ $FAILS -eq 0 ]]
