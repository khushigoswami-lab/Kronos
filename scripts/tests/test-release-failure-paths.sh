#!/usr/bin/env bash
set -euo pipefail

# Release-safety regression harness.  It executes copies of the release
# scripts with PATH shims; no Docker daemon, SSH host, or database is used.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
DEPLOY_SOURCE="${RELEASE_DEPLOY_SOURCE:-$REPO_ROOT/scripts/deploy-zero-downtime.sh}"
ROLLBACK_SOURCE="${RELEASE_ROLLBACK_SOURCE:-$REPO_ROOT/scripts/rollback.sh}"

TESTS=0
FAILS=0
SANDBOX="$(mktemp -d)"
trap 'rm -rf "$SANDBOX"' EXIT

pass() { TESTS=$((TESTS + 1)); printf '  ok  - %s\n' "$1"; }
fail() { TESTS=$((TESTS + 1)); FAILS=$((FAILS + 1)); printf '  FAIL - %s\n' "$1"; }

new_case() {
    CASE_DIR="$SANDBOX/$1"
    mkdir -p "$CASE_DIR/scripts" "$CASE_DIR/bin"
    cp "$DEPLOY_SOURCE" "$CASE_DIR/scripts/deploy-zero-downtime.sh"
    cp "$ROLLBACK_SOURCE" "$CASE_DIR/scripts/rollback.sh"
    if [[ -f "$REPO_ROOT/scripts/release-catalog-seed.sh" ]]; then
        cp "$REPO_ROOT/scripts/release-catalog-seed.sh" "$CASE_DIR/scripts/release-catalog-seed.sh"
    fi
    if [[ -d "$REPO_ROOT/scripts/lib" ]]; then
        cp -R "$REPO_ROOT/scripts/lib" "$CASE_DIR/scripts/lib"
    fi
    chmod +x "$CASE_DIR/scripts/deploy-zero-downtime.sh" "$CASE_DIR/scripts/rollback.sh"
    cat > "$CASE_DIR/bin/df" <<'MOCK'
#!/usr/bin/env bash
printf 'Use%%\n10%%\n'
MOCK
    cat > "$CASE_DIR/bin/sleep" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
    cat > "$CASE_DIR/bin/seq" <<'MOCK'
#!/usr/bin/env bash
# One synthetic poll is enough to exercise either the ready or unready branch.
printf '1\n'
MOCK
    cat > "$CASE_DIR/bin/flock" <<'MOCK'
#!/usr/bin/env bash
exit "${TASK_FLOCK_STATUS:-0}"
MOCK
    chmod +x "$CASE_DIR/bin/df" "$CASE_DIR/bin/sleep" "$CASE_DIR/bin/seq" "$CASE_DIR/bin/flock"
}

setup_remote_deploy_case() {
    mkdir -p "$CASE_DIR/remote/scripts/deploy"
    cp "$REPO_ROOT/scripts/deploy-next-remote.sh" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" 2>/dev/null || true
    if [[ -d "$REPO_ROOT/scripts/lib" ]]; then
        cp -R "$REPO_ROOT/scripts/lib" "$CASE_DIR/remote/scripts/lib"
    fi
}

# A backup is a gate before any accepted-release state advances.  This catches
# the old write-order bug where an undeployed tag became rollback default.
new_case backup-failure
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
echo 'synthetic pg_dump failure' >&2
exit 73
MOCK
chmod +x "$CASE_DIR/bin/docker"
set +e
(cd "$CASE_DIR" && PATH="$CASE_DIR/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh UNDEPLOYED_TAG) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 73 \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == RUNNING_TAG \
    && "$(cat "$CASE_DIR/.last-deploy-tag.prev")" == PRIOR_GOOD_TAG \
    && -s "$CASE_DIR/.last-deploy-attempt" ]]; then
    pass "backup failure preserves accepted pointers and records only an attempt"
else
    fail "backup failure preserves accepted pointers and records only an attempt"
fi

# The accepted receipt contains the current and previous tags as one atomic
# record.  Legacy tag files remain compatibility views, never the authority.
new_case accepted-receipt
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
printf 'app=sha256:app\nppt-service=sha256:ppt\n' > "$CASE_DIR/attempt-digests"
set +e
(cd "$CASE_DIR" && PROJECT_DIR="$CASE_DIR" bash -c '
    log_info() { :; }
    log_warn() { :; }
    log_error() { :; }
    source ./scripts/lib/release-safety.sh
    release_commit_accepted CANDIDATE_TAG attempt-digests
') > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 0 \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == CANDIDATE_TAG \
    && "$(cat "$CASE_DIR/.last-deploy-tag.prev")" == RUNNING_TAG \
    && "$(awk -F= '$1 == "current_tag" { print $2 }' "$CASE_DIR/.release-accepted")" == CANDIDATE_TAG \
    && "$(awk -F= '$1 == "previous_tag" { print $2 }' "$CASE_DIR/.release-accepted")" == RUNNING_TAG ]] \
    && cmp -s "$CASE_DIR/attempt-digests" "$CASE_DIR/.last-deploy-digests"; then
    pass "accepted receipt advances current and previous pointers together"
else
    fail "accepted receipt advances current and previous pointers together"
fi

# Every mutating release entry point must refuse to run while another release
# owns the host lock.  No Docker command may be reached in that case.
new_case release-lock
cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf 'docker reached despite lock contention\n' > "${TASK_DOCKER_RECEIPT:?}"
exit 99
MOCK
chmod +x "$CASE_DIR/bin/docker"
set +e
(cd "$CASE_DIR" && TASK_FLOCK_STATUS=1 TASK_DOCKER_RECEIPT="$CASE_DIR/deploy-docker.receipt" \
    PATH="$CASE_DIR/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh ANY_TAG) > "$CASE_DIR/deploy-output" 2>&1
status=$?
set -e
if [[ "$status" -eq 1 && ! -e "$CASE_DIR/deploy-docker.receipt" ]]; then
    pass "host release lock blocks deploy before Docker"
else
    fail "host release lock blocks deploy before Docker"
fi

set +e
(cd "$CASE_DIR" && TASK_FLOCK_STATUS=1 TASK_DOCKER_RECEIPT="$CASE_DIR/seed-docker.receipt" \
    PATH="$CASE_DIR/bin:$PATH" CI_REGISTRY_IMAGE=registry.example.com IMAGE_TAG=ANY_TAG \
    bash ./scripts/release-catalog-seed.sh) > "$CASE_DIR/seed-output" 2>&1
status=$?
set -e
if [[ "$status" -eq 1 && ! -e "$CASE_DIR/seed-docker.receipt" ]]; then
    pass "host release lock blocks catalog seed before Docker"
else
    fail "host release lock blocks catalog seed before Docker"
fi

# A failed remote checkout must not reach the deploy helper.  The target helper
# is deliberately separate so Git failures cannot be absorbed by optional
# cleanup handling in CI's shell expression.
new_case git-failure
setup_remote_deploy_case
cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
echo 'synthetic git failure' >&2
exit 71
MOCK
cat > "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" <<'MOCK'
#!/usr/bin/env bash
printf 'DEPLOY_STARTED\n' > deploy.receipt
MOCK
cat > "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/git" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" \
    "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" 2>/dev/null || true
set +e
(cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" \
    EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
    CI_REGISTRY_IMAGE=registry.example.com bash ./scripts/deploy-next-remote.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 71 && ! -e "$CASE_DIR/remote/deploy.receipt" ]]; then
    pass "remote checkout failure prevents deployment"
else
    fail "remote checkout failure prevents deployment"
fi

# The remote checkout has to match the full pipeline SHA; matching an image
# tag prefix alone is not enough to prevent a stale host checkout from deploy.
new_case checkout-sha-mismatch
setup_remote_deploy_case
cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
    rev-parse) printf 'ffffffffffffffffffffffffffffffffffffffff\n' ;;
    *) exit 0 ;;
esac
MOCK
cat > "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" <<'MOCK'
#!/usr/bin/env bash
printf 'DEPLOY_STARTED\n' > deploy.receipt
MOCK
cat > "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/git" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" \
    "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" 2>/dev/null || true
set +e
(cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" \
    EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
    CI_REGISTRY_IMAGE=registry.example.com bash ./scripts/deploy-next-remote.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -ne 0 && ! -e "$CASE_DIR/remote/deploy.receipt" ]]; then
    pass "mismatched remote checkout prevents deployment"
else
    fail "mismatched remote checkout prevents deployment"
fi

# Cleanup is explicitly optional.  Its failure is recorded but cannot mask a
# successful checkout or block the correctly pinned deploy command.
new_case cleanup-failure
setup_remote_deploy_case
cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
    rev-parse) printf '0123456789abcdef0123456789abcdef01234567\n' ;;
    *) exit 0 ;;
esac
MOCK
cat > "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" <<'MOCK'
#!/usr/bin/env bash
printf 'DEPLOY_STARTED\n' > deploy.receipt
MOCK
cat > "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" <<'MOCK'
#!/usr/bin/env bash
exit 75
MOCK
chmod +x "$CASE_DIR/bin/git" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" \
    "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" 2>/dev/null || true
set +e
(cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" \
    EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
    CI_REGISTRY_IMAGE=registry.example.com bash ./scripts/deploy-next-remote.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 0 && -e "$CASE_DIR/remote/deploy.receipt" ]]; then
    pass "optional cleanup failure still runs the pinned deploy"
else
    fail "optional cleanup failure still runs the pinned deploy"
fi

# Release state is deliberately untracked. Checkout preparation must never
# remove the accepted receipt, attempt record, or the pathname holding a live
# host flock before the deploy script can acquire it.
new_case checkout-preserves-release-state
setup_remote_deploy_case
printf 'current_tag=RUNNING_TAG\n' > "$CASE_DIR/remote/.release-accepted"
printf 'RUNNING_TAG\n' > "$CASE_DIR/remote/.last-deploy-tag"
printf 'tag=CANDIDATE_TAG\n' > "$CASE_DIR/remote/.last-deploy-attempt"
: > "$CASE_DIR/remote/.release.lock"
cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
    clean)
        rm -f .release-accepted .last-deploy-tag .last-deploy-attempt .release.lock
        ;;
    rev-parse) printf '0123456789abcdef0123456789abcdef01234567\n' ;;
esac
MOCK
cat > "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
test -f .release-accepted
test -f .last-deploy-tag
test -f .last-deploy-attempt
test -e .release.lock
printf 'DEPLOY_STARTED\n' > deploy.receipt
MOCK
cat > "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/git" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" \
    "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh" 2>/dev/null || true
set +e
(cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" \
    EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
    CI_REGISTRY_IMAGE=registry.example.com bash ./scripts/deploy-next-remote.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 0 && -e "$CASE_DIR/remote/deploy.receipt" ]]; then
    pass "pinned checkout preserves untracked release receipts and lock"
else
    fail "pinned checkout preserves untracked release receipts and lock"
fi

new_case checkout-lock
setup_remote_deploy_case
cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
printf 'GIT_RAN\n' > "${TASK_GIT_RECEIPT:?}"
exit 0
MOCK
chmod +x "$CASE_DIR/bin/git" "$CASE_DIR/remote/scripts/deploy-next-remote.sh" 2>/dev/null || true
set +e
(cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" TASK_FLOCK_STATUS=1 \
    TASK_GIT_RECEIPT="$CASE_DIR/git.receipt" \
    EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
    CI_REGISTRY_IMAGE=registry.example.com bash ./scripts/deploy-next-remote.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 1 && ! -e "$CASE_DIR/git.receipt" ]]; then
    pass "host lock blocks remote checkout mutation"
else
    fail "host lock blocks remote checkout mutation"
fi

ignored_paths="$(printf '%s\n' .release-accepted .last-deploy-tag .last-deploy-tag.prev .last-deploy-attempt .last-deploy-attempt-digests .release.lock \
    | git -C "$REPO_ROOT" check-ignore --no-index --stdin | wc -l)"
if [[ "$ignored_paths" -eq 6 ]]; then
    pass "release receipts and host lock are excluded from checkout cleanup"
else
    fail "release receipts and host lock are excluded from checkout cleanup"
fi

write_rollback_docker() {
    cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
log="${TASK_DOCKER_LOG:?}"
service_from_args() {
    local last=""
    for arg in "$@"; do last="$arg"; done
    printf '%s\n' "$last"
}
if [[ "$1" == compose ]]; then
    shift
    while [[ "$1" == -f ]]; do shift 2; done
    case "$1" in
        pull|up|rm|run) exit 0 ;;
        ps)
            if [[ "$2" == -q ]]; then
                svc="$3"
                printf 'old-%s\nnew-%s\n' "$svc" "$svc"
            else
                svc="$2"
            fi
            if [[ "$2" != -q && ( "${TASK_HEALTH:-healthy}" == unhealthy || "${TASK_UNHEALTHY_SERVICE:-}" == "$svc" ) ]]; then
                printf '{"Health":"healthy"}\n{"Health":"unhealthy"}\n'
            elif [[ "$2" != -q ]]; then
                printf '{"Health":"healthy"}\n{"Health":"healthy"}\n'
            fi
            exit 0
            ;;
    esac
fi
if [[ "$1" == image && "$2" == inspect ]]; then exit 0; fi
if [[ "$1" == inspect && "$3" == '{{.Created}} {{.Id}}' ]]; then
    for id in "${@:4}"; do
        case "$id" in
            old-*) printf '2026-01-01T00:00:00Z %s\n' "$id" ;;
            new-*) printf '2026-01-02T00:00:00Z %s\n' "$id" ;;
        esac
    done
    exit 0
fi
if [[ "$1" == inspect && "$3" == '{{.Config.Image}}' ]]; then
    id="$4"
    svc="${id#*-}"
    if [[ "${TASK_IMAGE:-expected}" == wrong ]]; then
        printf 'registry.example.com/%s:WRONG\n' "$svc"
    elif [[ "$svc" == bni-worker ]]; then
        printf 'registry.example.com/worker:ROLLBACK_TAG\n'
    else
        printf 'registry.example.com/%s:ROLLBACK_TAG\n' "$svc"
    fi
    exit 0
fi
if [[ "$1" == inspect ]]; then
    printf 'registry.example.com/example@sha256:abc\n'
    exit 0
fi
if [[ "$1" == stop || "$1" == rm ]]; then
    printf '%s %s\n' "$1" "$2" >> "$log"
    exit 0
fi
if [[ "$1" == images || "$1" == rmi || "$1" == ps ]]; then exit 0; fi
exit 0
MOCK
    chmod +x "$CASE_DIR/bin/docker"
}

run_rollback_case() {
    : > "$CASE_DIR/docker.log"
    set +e
    (cd "$CASE_DIR" && TASK_DOCKER_LOG="$CASE_DIR/docker.log" \
        PATH="$CASE_DIR/bin:$PATH" CI_REGISTRY_IMAGE=registry.example.com \
        TASK_HEALTH="$1" TASK_IMAGE="$2" TASK_UNHEALTHY_SERVICE="${3:-}" bash ./scripts/rollback.sh ROLLBACK_TAG) > "$CASE_DIR/output" 2>&1
    status=$?
    set -e
}

# No external HTTP response can justify removing a known-good replica when
# either replacement fails its own readiness check.
new_case rollback-unhealthy
write_rollback_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_rollback_case unhealthy expected
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" ]]; then
    pass "unhealthy rollback replacement preserves accepted app and PPT replicas"
else
    fail "unhealthy rollback replacement preserves accepted app and PPT replicas"
fi

new_case rollback-ppt-unhealthy
write_rollback_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_rollback_case healthy expected ppt-service
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" ]]; then
    pass "unhealthy PPT rollback replacement preserves accepted app and PPT replicas"
else
    fail "unhealthy PPT rollback replacement preserves accepted app and PPT replicas"
fi

# GitLab's parsed job contract, rather than a source-text match, must serialize
# the deploy, rollback, and catalog seed jobs in the same release lane.
if python - "$REPO_ROOT/.gitlab-ci.yml" <<'PY'
import sys
import yaml

with open(sys.argv[1], encoding="utf-8") as source:
    ci = yaml.safe_load(source)

assert all(ci[name]["resource_group"] == "bni-release" for name in (
    "deploy", "deploy-next", "rollback", "seed-modules-next",
))
gate = ci["deploy-helpers-test"]
assert "bash scripts/tests/test-release-failure-paths.sh" in gate["script"]
assert "py3-yaml" in gate["before_script"][0]
assert "scripts/lib/release-safety.sh" in gate["rules"][0]["changes"]
PY
then
    pass "CI serializes the release lane and runs the release-safety harness"
else
    fail "CI serializes the release lane and runs the release-safety harness"
fi

# A public 200 from some other replica is insufficient.  The newly started
# app/PPT pair must identify as the requested image before any old replica is
# drained.
new_case rollback-wrong-image
write_rollback_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_rollback_case healthy wrong
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" ]]; then
    pass "wrong-image rollback replacement preserves accepted app and PPT replicas"
else
    fail "wrong-image rollback replacement preserves accepted app and PPT replicas"
fi

write_deploy_docker() {
    cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
log="${TASK_DOCKER_LOG:?}"
service_from_args() {
    local last=""
    for arg in "$@"; do last="$arg"; done
    printf '%s\n' "$last"
}
if [[ "$1" == compose ]]; then
    shift
    while [[ "$1" == -f ]]; do shift 2; done
    case "$1" in
        exec)
            printf 'synthetic backup\n'
            exit 0
            ;;
        pull|up|rm|run) exit 0 ;;
        ps)
            if [[ "$2" == -q ]]; then
                svc="$3"
                printf 'old-%s\nnew-%s\n' "$svc" "$svc"
            else
                svc="$2"
            fi
            if [[ "$2" != -q && ( "${TASK_HEALTH:-healthy}" == unhealthy || "${TASK_UNHEALTHY_SERVICE:-}" == "$svc" ) ]]; then
                printf '{"Health":"healthy"}\n{"Health":"unhealthy"}\n'
            elif [[ "$2" != -q ]]; then
                printf '{"Health":"healthy"}\n{"Health":"healthy"}\n'
            fi
            exit 0
            ;;
    esac
fi
if [[ "$1" == image && "$2" == inspect ]]; then exit 0; fi
if [[ "$1" == inspect && "$3" == '{{.Created}} {{.Id}}' ]]; then
    for id in "${@:4}"; do
        case "$id" in
            old-*) printf '2026-01-01T00:00:00Z %s\n' "$id" ;;
            new-*) printf '2026-01-02T00:00:00Z %s\n' "$id" ;;
        esac
    done
    exit 0
fi
if [[ "$1" == inspect && "$3" == '{{.Config.Image}}' ]]; then
    id="$4"
    svc="${id#*-}"
    if [[ "${TASK_IMAGE:-expected}" == wrong ]]; then
        printf 'registry.example.com/%s:WRONG\n' "$svc"
    elif [[ "$svc" == bni-worker ]]; then
        printf 'registry.example.com/worker:CANDIDATE_TAG\n'
    else
        printf 'registry.example.com/%s:CANDIDATE_TAG\n' "$svc"
    fi
    exit 0
fi
if [[ "$1" == inspect ]]; then
    printf 'registry.example.com/example@sha256:abc\n'
    exit 0
fi
if [[ "$1" == stop || "$1" == rm ]]; then
    printf '%s %s\n' "$1" "$2" >> "$log"
    exit 0
fi
if [[ "$1" == ps ]]; then
    printf 'old-app\nstale-app\n'
    exit 0
fi
if [[ "$1" == images || "$1" == rmi ]]; then exit 0; fi
exit 0
MOCK
    chmod +x "$CASE_DIR/bin/docker"
}

run_deploy_case() {
    : > "$CASE_DIR/docker.log"
    set +e
    (cd "$CASE_DIR" && TASK_DOCKER_LOG="$CASE_DIR/docker.log" \
        PATH="$CASE_DIR/bin:$PATH" CI_REGISTRY_IMAGE=registry.example.com \
        TASK_HEALTH="$1" TASK_IMAGE="$2" TASK_UNHEALTHY_SERVICE="${3:-}" bash ./scripts/deploy-zero-downtime.sh CANDIDATE_TAG) > "$CASE_DIR/output" 2>&1
    status=$?
    set -e
}

# Forward deploy uses the same pair-preservation rule as rollback: incomplete
# readiness never drains the currently accepted app/PPT pair.
new_case deploy-unhealthy
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
write_deploy_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_deploy_case unhealthy expected
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == RUNNING_TAG ]]; then
    pass "unhealthy forward replacement preserves accepted app and PPT pair"
else
    fail "unhealthy forward replacement preserves accepted app and PPT pair"
fi

new_case deploy-ppt-unhealthy
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
write_deploy_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_deploy_case healthy expected ppt-service
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == RUNNING_TAG ]]; then
    pass "unhealthy PPT forward replacement preserves accepted app and PPT pair"
else
    fail "unhealthy PPT forward replacement preserves accepted app and PPT pair"
fi

new_case deploy-healthy
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
write_deploy_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_deploy_case healthy expected
if [[ "$status" -eq 0 \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == CANDIDATE_TAG \
    && "$(cat "$CASE_DIR/.last-deploy-tag.prev")" == RUNNING_TAG ]] \
    && grep -qx 'stop old-app' "$CASE_DIR/docker.log" \
    && grep -qx 'stop old-ppt-service' "$CASE_DIR/docker.log"; then
    pass "healthy exact-image app and PPT pair replaces accepted replicas"
else
    fail "healthy exact-image app and PPT pair replaces accepted replicas"
fi

printf '\nRan %s tests, %s failures\n' "$TESTS" "$FAILS"
[[ "$FAILS" -eq 0 ]]
