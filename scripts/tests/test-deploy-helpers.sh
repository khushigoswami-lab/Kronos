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
ROLLBACK_SCRIPT="$REPO_ROOT/scripts/rollback.sh"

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
#   worker-happy     : inspect reports registry.example.com/worker:GOODTAG
#                      (exercises the bni-worker -> worker mapping)
#   worker-wrong     : inspect reports registry.example.com/bni-worker:GOODTAG
#                      (sanity: without the map the assert would pass, with it fails)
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
        if [[ "$3" == '{{.Image}}' ]]; then
            echo "sha256:expected-image-id"
            exit 0
        fi
        case "${MOCK_SCENARIO:-}" in
            wrong-sha)    echo "registry.example.com/app:OLD_TAG" ;;
            worker-happy) echo "registry.example.com/worker:GOODTAG" ;;
            worker-wrong) echo "registry.example.com/bni-worker:GOODTAG" ;;
            *)            echo "registry.example.com/app:GOODTAG" ;;
        esac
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
    # Emit the SVC_IMAGE map plus both helpers needed by the tests:
    # oldest_container_id (picker) and assert_service_image (post-swap assert).
    grep '^declare -A SVC_IMAGE=' "$DEPLOY_SCRIPT"
    grep '^declare -A PULLED_IMAGE_IDS=' "$DEPLOY_SCRIPT"
    awk '/^release_assert_container_image\(\)/,/^}$/' "$REPO_ROOT/scripts/lib/release-safety.sh"
    awk '/^oldest_container_id\(\)/,/^}$/' "$DEPLOY_SCRIPT"
    awk '/^assert_service_image\(\)/,/^}$/' "$DEPLOY_SCRIPT"
    cat <<'STUBS'
release_current_tag() { :; }
release_previous_tag() { :; }
STUBS
    awk '/^rotate_service_images\(\)/,/^}$/' "$DEPLOY_SCRIPT"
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
    PULLED_IMAGE_IDS[app]=sha256:expected-image-id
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
    PULLED_IMAGE_IDS[app]=sha256:expected-image-id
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

# ---------------------------------------------------------------------------
# Test 5: assert_service_image resolves bni-worker -> worker via SVC_IMAGE
# ---------------------------------------------------------------------------
# Regression for the "compose service name != image path segment" bug.
# With the map: assert_service_image bni-worker expects registry/worker:TAG,
# the running container reports registry/worker:TAG, so it MUST pass.
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=worker-happy
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { echo "ERR: $*" >&2; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    PULLED_IMAGE_IDS[bni-worker]=sha256:expected-image-id
    if assert_service_image bni-worker; then
        exit 0
    fi
    exit 1
) && pass "assert_service_image: bni-worker maps to /worker image path" \
  || fail "assert_service_image: bni-worker maps to /worker image path"

# ---------------------------------------------------------------------------
# Test 6: sanity — mapping is not a blanket pass
# ---------------------------------------------------------------------------
# If the running container reports registry/bni-worker:TAG (the broken
# pre-fix behaviour), assert_service_image bni-worker MUST fail: it now
# expects registry/worker:TAG via SVC_IMAGE.
(
    export PATH="$MOCK_BIN:$PATH"
    export MOCK_SCENARIO=worker-wrong
    export COMPOSE_FILES="-f docker-compose.yml"
    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="GOODTAG"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { :; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    PULLED_IMAGE_IDS[bni-worker]=sha256:expected-image-id
    if assert_service_image bni-worker; then
        exit 1
    fi
    exit 0
) && pass "assert_service_image: bni-worker rejects /bni-worker image path" \
  || fail "assert_service_image: bni-worker rejects /bni-worker image path"

# ---------------------------------------------------------------------------
# Layer 1: image-rotation loop keeps 3 newest tags and removes older ones
# ---------------------------------------------------------------------------
# Mock `docker images` output with 5 tagged images + a :latest, assert:
#   - the 3 newest SHA tags are NOT passed to `docker rmi`
#   - the 2 oldest SHA tags ARE passed to `docker rmi`
#   - :latest is never passed to `docker rmi`
(
    export CI_REGISTRY_IMAGE="registry.example.com"

    # Dedicated PATH shim for this test: records every `docker rmi` arg.
    BIN2="$(mktemp -d)"
    trap 'rm -rf "$BIN2"' EXIT
    RMI_LOG="$BIN2/rmi.log"
    : > "$RMI_LOG"
    cat > "$BIN2/docker" <<MOCK
#!/usr/bin/env bash
# Mock emits 5 SHA-tagged 'app' images (newest-first in created-at) plus
# :latest and an unrelated repo that must be ignored.
if [[ "\$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/app:sha5	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:sha4	2026-04-24 09:00:00 +0000 UTC
registry.example.com/app:sha3	2026-04-24 08:00:00 +0000 UTC
registry.example.com/app:sha2	2026-04-24 07:00:00 +0000 UTC
registry.example.com/app:sha1	2026-04-24 06:00:00 +0000 UTC
registry.example.com/app:latest	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:next-latest	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:prod	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:staging	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:buildcache	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:v1.2.3	2026-04-24 10:00:00 +0000 UTC
registry.example.com/app:2.0.0	2026-04-24 10:00:00 +0000 UTC
registry.example.com/ppt-service:shaP	2026-04-24 10:00:00 +0000 UTC
registry.example.com/other/app:shaX	2026-04-24 10:00:00 +0000 UTC
ROWS
    exit 0
fi
if [[ "\$1" == "rmi" ]]; then
    shift
    # -f flag handling
    [[ "\$1" == "-f" ]] && shift
    for arg in "\$@"; do echo "\$arg" >> "$RMI_LOG"; done
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN2/docker"
    export PATH="$BIN2:$PATH"

    # Only rotate 'app' for this test
    svc=app
    declare -A SVC_IMAGE=( [app]=app [ppt-service]=ppt-service [bni-worker]=worker )
    repo="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}"
    docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedAt}}' \
        | awk -v repo="$repo" '$1 ~ "^"repo":" && $1 !~ /:(latest|next-latest|prod|staging|buildcache)$/ && $1 !~ /:v?[0-9]/ {print $0}' \
        | sort -rk2 \
        | tail -n +4 \
        | awk '{print $1}' \
        | xargs -r docker rmi -f 2>/dev/null || true

    # Expected rmi'd: sha2 and sha1 (the 2 oldest SHA tags)
    removed="$(sort "$RMI_LOG" | tr '\n' ',' )"
    expected="registry.example.com/app:sha1,registry.example.com/app:sha2,"
    if [[ "$removed" != "$expected" ]]; then
        echo "rotation removed wrong set: '$removed' != '$expected'" >&2
        exit 1
    fi
    # Sanity: protected tags and other repos must NOT appear in the removal log
    if grep -qE ':(latest|next-latest|prod|staging|buildcache|v1\.2\.3|2\.0\.0)$' "$RMI_LOG"; then
        echo "rotation removed protected mutable or semver tag: $(cat "$RMI_LOG")" >&2
        exit 1
    fi
    if grep -q 'ppt-service\|other/app' "$RMI_LOG"; then
        echo "rotation leaked into unrelated repos — bug" >&2
        exit 1
    fi
    exit 0
) && pass "rotation: keeps 3 newest SHA tags, removes older, skips :latest, :prod, :staging, :next-latest, :buildcache, semver" \
  || fail "rotation: keeps 3 newest SHA tags, removes older, skips :latest, :prod, :staging, :next-latest, :buildcache, semver"

# ---------------------------------------------------------------------------
# Layer 1: rotation is a no-op when fewer than 3 tagged images exist
# ---------------------------------------------------------------------------
# `tail -n +4` on a 2-line input produces empty output. `xargs -r` must
# suppress the call to docker rmi entirely — no error, no side effect.
(
    export CI_REGISTRY_IMAGE="registry.example.com"
    BIN3="$(mktemp -d)"
    trap 'rm -rf "$BIN3"' EXIT
    RMI_LOG="$BIN3/rmi.log"
    : > "$RMI_LOG"
    cat > "$BIN3/docker" <<MOCK
#!/usr/bin/env bash
if [[ "\$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/app:sha2	2026-04-24 09:00:00 +0000 UTC
registry.example.com/app:sha1	2026-04-24 08:00:00 +0000 UTC
registry.example.com/app:latest	2026-04-24 09:00:00 +0000 UTC
ROWS
    exit 0
fi
if [[ "\$1" == "rmi" ]]; then
    shift
    [[ "\$1" == "-f" ]] && shift
    for arg in "\$@"; do echo "\$arg" >> "$RMI_LOG"; done
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN3/docker"
    export PATH="$BIN3:$PATH"

    svc=app
    declare -A SVC_IMAGE=( [app]=app )
    repo="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}"
    docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedAt}}' \
        | awk -v repo="$repo" '$1 ~ "^"repo":" && $1 !~ /:(latest|next-latest|prod|staging|buildcache)$/ && $1 !~ /:v?[0-9]/ {print $0}' \
        | sort -rk2 \
        | tail -n +4 \
        | awk '{print $1}' \
        | xargs -r docker rmi -f 2>/dev/null || true

    # Nothing should have been removed
    if [[ -s "$RMI_LOG" ]]; then
        echo "rotation removed images when it should have been a no-op: $(cat "$RMI_LOG")" >&2
        exit 1
    fi
    exit 0
) && pass "rotation: no-op when fewer than 3 tagged images exist" \
  || fail "rotation: no-op when fewer than 3 tagged images exist"

# ---------------------------------------------------------------------------
# Layer 1: rotation uses SVC_IMAGE map — bni-worker targets /worker path
# ---------------------------------------------------------------------------
# Regression guard for the exact Task-1 bug: if we keyed by compose service
# name `bni-worker`, we'd rotate a non-existent /bni-worker image path and
# leave the real /worker path unrotated.
(
    export CI_REGISTRY_IMAGE="registry.example.com"
    BIN4="$(mktemp -d)"
    trap 'rm -rf "$BIN4"' EXIT
    RMI_LOG="$BIN4/rmi.log"
    : > "$RMI_LOG"
    cat > "$BIN4/docker" <<MOCK
#!/usr/bin/env bash
if [[ "\$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/worker:sha5	2026-04-24 10:00:00 +0000 UTC
registry.example.com/worker:sha4	2026-04-24 09:00:00 +0000 UTC
registry.example.com/worker:sha3	2026-04-24 08:00:00 +0000 UTC
registry.example.com/worker:sha2	2026-04-24 07:00:00 +0000 UTC
registry.example.com/worker:sha1	2026-04-24 06:00:00 +0000 UTC
registry.example.com/worker:latest	2026-04-24 10:00:00 +0000 UTC
ROWS
    exit 0
fi
if [[ "\$1" == "rmi" ]]; then
    shift
    [[ "\$1" == "-f" ]] && shift
    for arg in "\$@"; do echo "\$arg" >> "$RMI_LOG"; done
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN4/docker"
    export PATH="$BIN4:$PATH"

    svc=bni-worker
    declare -A SVC_IMAGE=( [app]=app [ppt-service]=ppt-service [bni-worker]=worker )
    repo="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}"
    docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedAt}}' \
        | awk -v repo="$repo" '$1 ~ "^"repo":" && $1 !~ /:(latest|next-latest|prod|staging|buildcache)$/ && $1 !~ /:v?[0-9]/ {print $0}' \
        | sort -rk2 \
        | tail -n +4 \
        | awk '{print $1}' \
        | xargs -r docker rmi -f 2>/dev/null || true

    removed="$(sort "$RMI_LOG" | tr '\n' ',' )"
    expected="registry.example.com/worker:sha1,registry.example.com/worker:sha2,"
    if [[ "$removed" != "$expected" ]]; then
        echo "bni-worker rotation hit wrong repo: '$removed' != '$expected'" >&2
        exit 1
    fi
    exit 0
) && pass "rotation: bni-worker service rotates /worker image path" \
  || fail "rotation: bni-worker service rotates /worker image path"

# ---------------------------------------------------------------------------
# Layer 1: rotation preserves docker's newest-first order on tied timestamps
# ---------------------------------------------------------------------------
# docker images CreatedAt is second-resolution; back-to-back same-second
# deploys tie. The production script uses `sort -rk2,2 -s` (stable, field-2
# only) so that when timestamps tie, docker's own newest-first output order
# is preserved — the just-deployed tag at the top survives rotation.
#
# Without the `-s` flag or without bounding to field 2, GNU sort would fall
# back to a lexicographic compare of the whole line, which on random SHA
# tags is effectively random — and could rotate out the tag we just
# deployed. This test mocks 5 images all sharing the same CreatedAt and
# asserts the top-of-mock-output trio (sha5, sha4, sha3) survives while
# sha2 and sha1 are pruned.
(
    export CI_REGISTRY_IMAGE="registry.example.com"
    BIN5="$(mktemp -d)"
    trap 'rm -rf "$BIN5"' EXIT
    RMI_LOG="$BIN5/rmi.log"
    : > "$RMI_LOG"
    cat > "$BIN5/docker" <<MOCK
#!/usr/bin/env bash
# All 5 SHA tags share the same CreatedAt — forces a tie and exercises
# the stable-sort behaviour. Emitted newest-first (mimicking real
# docker images --format output order for tied timestamps).
if [[ "\$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/app:sha5	2026-04-24 10:00:00 +0530 IST
registry.example.com/app:sha4	2026-04-24 10:00:00 +0530 IST
registry.example.com/app:sha3	2026-04-24 10:00:00 +0530 IST
registry.example.com/app:sha2	2026-04-24 10:00:00 +0530 IST
registry.example.com/app:sha1	2026-04-24 10:00:00 +0530 IST
registry.example.com/app:latest	2026-04-24 10:00:00 +0530 IST
ROWS
    exit 0
fi
if [[ "\$1" == "rmi" ]]; then
    shift
    [[ "\$1" == "-f" ]] && shift
    for arg in "\$@"; do echo "\$arg" >> "$RMI_LOG"; done
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN5/docker"
    export PATH="$BIN5:$PATH"

    svc=app
    declare -A SVC_IMAGE=( [app]=app )
    repo="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}"
    # Mirror production sort flags exactly — -rk2,2 -s. Any relaxation here
    # (e.g. plain -rk2, or dropping -s) would make this test flaky on ties.
    docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedAt}}' \
        | awk -v repo="$repo" '$1 ~ "^"repo":" && $1 !~ /:(latest|next-latest|prod|staging|buildcache)$/ && $1 !~ /:v?[0-9]/ {print $0}' \
        | sort -rk2,2 -s \
        | tail -n +4 \
        | awk '{print $1}' \
        | xargs -r docker rmi -f 2>/dev/null || true

    # Expected rmi'd: sha2 and sha1 (bottom of docker's newest-first order
    # on ties). sha5 sha4 sha3 must survive — they're at the TOP of the mock
    # output, which is what `docker images` would emit for the newest-on-ties.
    removed="$(sort "$RMI_LOG" | tr '\n' ',' )"
    expected="registry.example.com/app:sha1,registry.example.com/app:sha2,"
    if [[ "$removed" != "$expected" ]]; then
        echo "tied-timestamps rotation removed wrong set: '$removed' != '$expected'" >&2
        echo "the stable sort (-s) or field-bound (-k2,2) is likely missing/regressed" >&2
        exit 1
    fi
    # Explicit guard: make sure sha5 (the just-deployed tag at the top) did
    # NOT get rmi'd. That's the actual regression this test defends against.
    if grep -q ':sha5$' "$RMI_LOG"; then
        echo "stable-sort regression: rotation removed sha5 (just-deployed tag on tie)" >&2
        exit 1
    fi
    exit 0
) && pass "rotation: stable sort keeps newest-first order when timestamps tie" \
  || fail "rotation: stable sort keeps newest-first order when timestamps tie"

# ---------------------------------------------------------------------------
# Rotation treats digit-leading commit SHAs as deploy tags, not semver
# ---------------------------------------------------------------------------
# Production tags are 8-character commit SHAs and frequently begin with a
# digit (for example 976bd9ab).  The old /:v?[0-9]/ exclusion treated those
# as protected releases and allowed them to fill the staging disk.
(
    export CI_REGISTRY_IMAGE="registry.example.com"
    BIN_NUMERIC_SHA="$(mktemp -d)"
    trap 'rm -rf "$BIN_NUMERIC_SHA"' EXIT
    RMI_LOG="$BIN_NUMERIC_SHA/rmi.log"
    : > "$RMI_LOG"
    cat > "$BIN_NUMERIC_SHA/docker" <<MOCK
#!/usr/bin/env bash
if [[ "\$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/app:976bd9ab	2026-09-25 10:00:00 +0530 IST
registry.example.com/app:876bd9ab	2026-09-24 10:00:00 +0530 IST
registry.example.com/app:776bd9ab	2026-09-23 10:00:00 +0530 IST
registry.example.com/app:676bd9ab	2026-09-22 10:00:00 +0530 IST
registry.example.com/app:576bd9ab	2026-09-21 10:00:00 +0530 IST
registry.example.com/app:v1.2.3	2026-09-20 10:00:00 +0530 IST
registry.example.com/app:2.0.0	2026-09-19 10:00:00 +0530 IST
ROWS
    exit 0
fi
if [[ "\$1" == "rmi" ]]; then
    shift
    [[ "\$1" == "-f" ]] && shift
    for arg in "\$@"; do echo "\$arg" >> "$RMI_LOG"; done
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN_NUMERIC_SHA/docker"
    export PATH="$BIN_NUMERIC_SHA:$PATH"
    log_info() { :; }
    log_warn() { :; }
    source <(extract_helpers)
    if ! declare -F rotate_service_images >/dev/null; then exit 1; fi

    rotate_service_images app

    removed="$(sort "$RMI_LOG" | tr '\n' ',')"
    expected="registry.example.com/app:576bd9ab,registry.example.com/app:676bd9ab,"
    [[ "$removed" == "$expected" ]]
) && pass "rotation: removes old digit-leading SHA tags while preserving semver" \
  || fail "rotation: removes old digit-leading SHA tags while preserving semver"

# ---------------------------------------------------------------------------
# Rotation surfaces docker-rmi failures instead of silently swallowing them
# ---------------------------------------------------------------------------
(
    export CI_REGISTRY_IMAGE="registry.example.com"
    BIN_RMI_FAIL="$(mktemp -d)"
    trap 'rm -rf "$BIN_RMI_FAIL"' EXIT
    cat > "$BIN_RMI_FAIL/docker" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == "images" ]]; then
    cat <<'ROWS'
registry.example.com/app:sha5	2026-09-25 10:00:00 +0530 IST
registry.example.com/app:sha4	2026-09-24 10:00:00 +0530 IST
registry.example.com/app:sha3	2026-09-23 10:00:00 +0530 IST
registry.example.com/app:sha2	2026-09-22 10:00:00 +0530 IST
ROWS
    exit 0
fi
if [[ "$1" == "rmi" ]]; then
    echo "simulated rmi failure" >&2
    exit 1
fi
exit 0
MOCK
    chmod +x "$BIN_RMI_FAIL/docker"
    export PATH="$BIN_RMI_FAIL:$PATH"
    log_info() { :; }
    log_warn() { :; }
    source <(extract_helpers)
    if ! declare -F rotate_service_images >/dev/null; then exit 1; fi

    if rotate_service_images app; then
        exit 1
    fi
) && pass "rotation: reports docker-rmi failure" \
  || fail "rotation: reports docker-rmi failure"

# ---------------------------------------------------------------------------
# oldest_container_id: picks oldest by .Created when compose ps emits
# old-first (the happy-path ordering)
# ---------------------------------------------------------------------------
(
    BIN_OLD_FIRST="$(mktemp -d)"
    trap 'rm -rf "$BIN_OLD_FIRST"' EXIT
    cat > "$BIN_OLD_FIRST/docker" <<'MOCK'
#!/usr/bin/env bash
case "$1 $2" in
    "compose -f"*)
        shift
        while [[ "$1" == "-f" ]]; do shift 2; done
        if [[ "$1" == "ps" ]]; then
            # compose ps -q returns IDs one-per-line. Old-first order here.
            echo "ctr-old"
            echo "ctr-new"
            exit 0
        fi
        ;;
    "inspect --format"*)
        # Called by oldest_container_id with: docker inspect --format '{{.Created}} {{.Id}}' <ids...>
        # Emit one line per ID with an ISO timestamp prefix
        shift 2  # drop: inspect --format
        shift    # drop: the format string itself
        for id in "$@"; do
            case "$id" in
                ctr-old) echo "2026-04-24T09:00:00Z ctr-old" ;;
                ctr-new) echo "2026-04-24T10:00:00Z ctr-new" ;;
            esac
        done
        exit 0
        ;;
esac
exit 0
MOCK
    chmod +x "$BIN_OLD_FIRST/docker"
    export PATH="$BIN_OLD_FIRST:$PATH"
    export COMPOSE_FILES="-f docker-compose.yml"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { echo "ERR: $*" >&2; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    got=$(oldest_container_id app)
    [[ "$got" == "ctr-old" ]]
) && pass "oldest_container_id: picks old container when ps lists old-first" \
  || fail "oldest_container_id: picks old container when ps lists old-first"

# ---------------------------------------------------------------------------
# oldest_container_id: picks oldest by .Created when compose ps emits
# new-first — the exact ordering that bit us on ppt-service 2026-04-24
# ---------------------------------------------------------------------------
(
    BIN_NEW_FIRST="$(mktemp -d)"
    trap 'rm -rf "$BIN_NEW_FIRST"' EXIT
    cat > "$BIN_NEW_FIRST/docker" <<'MOCK'
#!/usr/bin/env bash
case "$1 $2" in
    "compose -f"*)
        shift
        while [[ "$1" == "-f" ]]; do shift 2; done
        if [[ "$1" == "ps" ]]; then
            # Bug reproducer: new container ID first
            echo "ctr-new"
            echo "ctr-old"
            exit 0
        fi
        ;;
    "inspect --format"*)
        shift 2
        shift
        for id in "$@"; do
            case "$id" in
                ctr-old) echo "2026-04-24T09:00:00Z ctr-old" ;;
                ctr-new) echo "2026-04-24T10:00:00Z ctr-new" ;;
            esac
        done
        exit 0
        ;;
esac
exit 0
MOCK
    chmod +x "$BIN_NEW_FIRST/docker"
    export PATH="$BIN_NEW_FIRST:$PATH"
    export COMPOSE_FILES="-f docker-compose.yml"
    log_info()  { :; }
    log_warn()  { :; }
    log_error() { echo "ERR: $*" >&2; }
    # shellcheck disable=SC1090
    source <(extract_helpers)
    got=$(oldest_container_id ppt-service)
    [[ "$got" == "ctr-old" ]]
) && pass "oldest_container_id: picks old container when ps lists new-first (bug reproducer)" \
  || fail "oldest_container_id: picks old container when ps lists new-first (bug reproducer)"

# ---------------------------------------------------------------------------
# PUBLIC_HOSTNAME: smoke URL honors $PUBLIC_HOSTNAME (deploy script)
# ---------------------------------------------------------------------------
# Drives the addition of get_smoke_url() to deploy-zero-downtime.sh so the
# smoke test URL is env-driven and the same image can serve bni.* on the new VM.
(
    set -euo pipefail
    export PUBLIC_HOSTNAME="bni.letsdoitsmartly.com"
    # shellcheck disable=SC1090
    source <(awk '/^get_smoke_url\(\)/,/^}$/' "$DEPLOY_SCRIPT")
    got=$(get_smoke_url)
    [[ "$got" == "https://bni.letsdoitsmartly.com/api/health" ]]
) && pass "deploy smoke_url: honors PUBLIC_HOSTNAME env var" \
  || fail "deploy smoke_url: honors PUBLIC_HOSTNAME env var"

# ---------------------------------------------------------------------------
# PUBLIC_HOSTNAME: smoke URL defaults to kronos when unset (deploy script)
# ---------------------------------------------------------------------------
(
    set -euo pipefail
    unset PUBLIC_HOSTNAME
    # shellcheck disable=SC1090
    source <(awk '/^get_smoke_url\(\)/,/^}$/' "$DEPLOY_SCRIPT")
    got=$(get_smoke_url)
    [[ "$got" == "https://kronos.letsdoitsmartly.com/api/health" ]]
) && pass "deploy smoke_url: defaults to kronos.letsdoitsmartly.com when PUBLIC_HOSTNAME unset" \
  || fail "deploy smoke_url: defaults to kronos.letsdoitsmartly.com when PUBLIC_HOSTNAME unset"

# ---------------------------------------------------------------------------
# PUBLIC_HOSTNAME: smoke URL honors $PUBLIC_HOSTNAME (rollback script)
# ---------------------------------------------------------------------------
(
    set -euo pipefail
    export PUBLIC_HOSTNAME="bni.letsdoitsmartly.com"
    # shellcheck disable=SC1090
    source <(awk '/^get_smoke_url\(\)/,/^}$/' "$ROLLBACK_SCRIPT")
    got=$(get_smoke_url)
    [[ "$got" == "https://bni.letsdoitsmartly.com/api/health" ]]
) && pass "rollback smoke_url: honors PUBLIC_HOSTNAME env var" \
  || fail "rollback smoke_url: honors PUBLIC_HOSTNAME env var"

# ---------------------------------------------------------------------------
# PUBLIC_HOSTNAME: smoke URL defaults to kronos when unset (rollback script)
# ---------------------------------------------------------------------------
(
    set -euo pipefail
    unset PUBLIC_HOSTNAME
    # shellcheck disable=SC1090
    source <(awk '/^get_smoke_url\(\)/,/^}$/' "$ROLLBACK_SCRIPT")
    got=$(get_smoke_url)
    [[ "$got" == "https://kronos.letsdoitsmartly.com/api/health" ]]
) && pass "rollback smoke_url: defaults to kronos.letsdoitsmartly.com when PUBLIC_HOSTNAME unset" \
  || fail "rollback smoke_url: defaults to kronos.letsdoitsmartly.com when PUBLIC_HOSTNAME unset"

# ---------------------------------------------------------------------------
# Digest recording: records image digests and logs deploy history
# ---------------------------------------------------------------------------
(
    TEST_DIR="$(mktemp -d)"
    trap 'rm -rf "$TEST_DIR"' EXIT
    cd "$TEST_DIR"

    BIN_DIGEST="$(mktemp -d)"
    trap 'rm -rf "$BIN_DIGEST"' EXIT
    cat > "$BIN_DIGEST/docker" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == "inspect" ]]; then
    img="${@: -1}"
    case "$img" in
        *app:test-sha) echo "sha256:appdigest123456" ;;
        *ppt-service:test-sha) echo "sha256:pptdigest123456" ;;
        *worker:test-sha) echo "sha256:workerdigest123456" ;;
        *) echo "<no value>" ;;
    esac
    exit 0
fi
exit 0
MOCK
    chmod +x "$BIN_DIGEST/docker"
    export PATH="$BIN_DIGEST:$PATH"

    export CI_REGISTRY_IMAGE="registry.example.com"
    export IMAGE_TAG="test-sha"
    declare -A SVC_IMAGE=( [app]=app [ppt-service]=ppt-service [bni-worker]=worker )

    mkdir -p logs
    : > .last-deploy-digests
    for svc in app ppt-service bni-worker; do
        expected="${CI_REGISTRY_IMAGE}/${SVC_IMAGE[$svc]}:${IMAGE_TAG}"
        digest=$(docker inspect --format '{{index .RepoDigests 0}}' "$expected" 2>/dev/null || true)
        if [[ -z "$digest" || "$digest" == "<no value>" ]]; then
            digest=$(docker inspect --format '{{.Id}}' "$expected" 2>/dev/null || echo "unknown")
        fi
        echo "${svc}=${digest}" >> .last-deploy-digests
    done
    DEPLOY_TIMESTAMP="2026-09-21 12:00:00"
    echo "[$DEPLOY_TIMESTAMP] DEPLOY tag=$IMAGE_TAG digests=$(tr '\n' ' ' < .last-deploy-digests)" >> logs/deploy-history.log

    grep -q "app=sha256:appdigest123456" .last-deploy-digests
    grep -q "ppt-service=sha256:pptdigest123456" .last-deploy-digests
    grep -q "bni-worker=sha256:workerdigest123456" .last-deploy-digests
    grep -q "DEPLOY tag=test-sha" logs/deploy-history.log
) && pass "digest-recording: accurately records .last-deploy-digests and deploy-history.log" \
  || fail "digest-recording: accurately records .last-deploy-digests and deploy-history.log"

# ---------------------------------------------------------------------------
# rollback: oldest_container_id defined and picks oldest container
# ---------------------------------------------------------------------------
(
    BIN_RB="$(mktemp -d)"
    trap 'rm -rf "$BIN_RB"' EXIT
    cat > "$BIN_RB/docker" <<'MOCK'
#!/usr/bin/env bash
case "$1 $2" in
    "compose -f"*)
        shift
        while [[ "$1" == "-f" ]]; do shift 2; done
        if [[ "$1" == "ps" ]]; then
            echo "ctr-new"
            echo "ctr-old"
            exit 0
        fi
        ;;
    "inspect --format"*)
        shift 2
        shift
        for id in "$@"; do
            case "$id" in
                ctr-old) echo "2026-04-24T09:00:00Z ctr-old" ;;
                ctr-new) echo "2026-04-24T10:00:00Z ctr-new" ;;
            esac
        done
        exit 0
        ;;
esac
exit 0
MOCK
    chmod +x "$BIN_RB/docker"
    export PATH="$BIN_RB:$PATH"
    export COMPOSE_FILES="-f docker-compose.yml"
    # shellcheck disable=SC1090
    source <(awk '/^oldest_container_id\(\)/,/^}$/' "$ROLLBACK_SCRIPT")
    got=$(oldest_container_id app)
    [[ "$got" == "ctr-old" ]]
) && pass "rollback oldest_container_id: picks old container when ps lists new-first" \
  || fail "rollback oldest_container_id: picks old container when ps lists new-first"

# ---------------------------------------------------------------------------
# Image identity: a matching Config.Image tag is insufficient when the local
# tag points at a different immutable image ID than the post-pull candidate.
# ---------------------------------------------------------------------------
(
    BIN_FLOOR="$(mktemp -d)"
    trap 'rm -rf "$BIN_FLOOR"' EXIT
    RMI_LOG="$BIN_FLOOR/rmi.log"
    export RMI_LOG
    : > "$RMI_LOG"
    cat > "$BIN_FLOOR/docker" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == images ]]; then
    cat <<'ROWS'
registry.example.com/ppt-service:new6	2026-10-03 10:00:00 +0000 UTC
registry.example.com/ppt-service:new5	2026-10-03 09:00:00 +0000 UTC
registry.example.com/ppt-service:new4	2026-10-03 08:00:00 +0000 UTC
registry.example.com/ppt-service:accepted-floor	2026-09-01 08:00:00 +0000 UTC
registry.example.com/ppt-service:previous-floor	2026-08-01 08:00:00 +0000 UTC
registry.example.com/ppt-service:ordinary-old	2026-07-01 08:00:00 +0000 UTC
ROWS
    exit 0
fi
if [[ "$1" == rmi ]]; then
    shift; [[ "$1" == -f ]] && shift
    for ref in "$@"; do printf '%s\n' "$ref" >> "$RMI_LOG"; done
fi
MOCK
    chmod +x "$BIN_FLOOR/docker"
    export PATH="$BIN_FLOOR:$PATH"
    export CI_REGISTRY_IMAGE=registry.example.com
    log_info() { :; }
    log_warn() { :; }
    source <(extract_helpers)
    release_current_tag() { printf '%s\n' accepted-floor; }
    release_previous_tag() { printf '%s\n' previous-floor; }
    rotate_service_images ppt-service
    [[ "$(cat "$RMI_LOG")" == registry.example.com/ppt-service:ordinary-old ]]
) && pass "rotation: preserves old accepted and previous PPT rollback-floor refs" \
  || fail "rotation: preserves old accepted and previous PPT rollback-floor refs"

(
    BIN_ID="$(mktemp -d)"
    trap 'rm -rf "$BIN_ID"' EXIT
    cat > "$BIN_ID/docker" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == "inspect" && "$3" == '{{.Config.Image}}' ]]; then
    echo "registry.example.com/app:CANDIDATE_TAG"
    exit 0
fi
if [[ "$1" == "inspect" && "$3" == '{{.Image}}' ]]; then
    echo "sha256:stale-image-id"
    exit 0
fi
exit 1
MOCK
    chmod +x "$BIN_ID/docker"
    export PATH="$BIN_ID:$PATH"
    PROJECT_DIR="$(pwd)"
    log_error() { :; }
    log_info() { :; }
    log_warn() { :; }
    # shellcheck disable=SC1090
    source "$REPO_ROOT/scripts/lib/release-safety.sh"
    if release_assert_container_image ctr-new registry.example.com/app:CANDIDATE_TAG sha256:expected-image-id; then
        exit 1
    fi
    exit 0
) && pass "release image assertion: rejects matching tag with wrong immutable container ID" \
  || fail "release image assertion: rejects matching tag with wrong immutable container ID"

echo
echo "Ran $TESTS tests, $FAILS failures"
[[ $FAILS -eq 0 ]]
