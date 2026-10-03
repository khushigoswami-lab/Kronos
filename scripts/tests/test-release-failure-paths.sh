#!/usr/bin/env bash
set -euo pipefail

# Release-safety regression harness.  It executes copies of the release
# scripts with PATH shims; no Docker daemon, SSH host, or database is used.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
DEPLOY_SOURCE="${RELEASE_DEPLOY_SOURCE:-$REPO_ROOT/scripts/deploy-zero-downtime.sh}"
ROLLBACK_SOURCE="${RELEASE_ROLLBACK_SOURCE:-$REPO_ROOT/scripts/rollback.sh}"
BOOTSTRAP_SOURCE="${RELEASE_BOOTSTRAP_SOURCE:-$REPO_ROOT/scripts/release-bootstrap.sh}"

TESTS=0
FAILS=0
SANDBOX="$(mktemp -d)"
trap 'rm -rf "$SANDBOX"' EXIT

pass() { TESTS=$((TESTS + 1)); printf '  ok  - %s\n' "$1"; }
fail() { TESTS=$((TESTS + 1)); FAILS=$((FAILS + 1)); printf '  FAIL - %s\n' "$1"; }

new_case() {
    CASE_DIR="$SANDBOX/$1"
    mkdir -p "$CASE_DIR/scripts/deploy" "$CASE_DIR/bin"
    cp "$DEPLOY_SOURCE" "$CASE_DIR/scripts/deploy-zero-downtime.sh"
    cp "$ROLLBACK_SOURCE" "$CASE_DIR/scripts/rollback.sh"
    if [[ -f "$REPO_ROOT/scripts/release-catalog-seed.sh" ]]; then
        cp "$REPO_ROOT/scripts/release-catalog-seed.sh" "$CASE_DIR/scripts/release-catalog-seed.sh"
    fi
    if [[ -d "$REPO_ROOT/scripts/lib" ]]; then
        cp -R "$REPO_ROOT/scripts/lib" "$CASE_DIR/scripts/lib"
    fi
    chmod +x "$CASE_DIR/scripts/deploy-zero-downtime.sh" "$CASE_DIR/scripts/rollback.sh"
    if [[ -f "$REPO_ROOT/scripts/deploy/docker-cleanup.sh" ]]; then
        cp "$REPO_ROOT/scripts/deploy/docker-cleanup.sh" "$CASE_DIR/scripts/deploy/docker-cleanup.sh"
        chmod +x "$CASE_DIR/scripts/deploy/docker-cleanup.sh"
    fi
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

# The first hardened release reaches hosts that predate both the remote deploy
# helper and the shared safety library.  This setup deliberately leaves those
# files absent until the fake pinned checkout materializes them.
setup_bootstrap_case() {
    mkdir -p "$CASE_DIR/remote/scripts/deploy"
    cp "$BOOTSTRAP_SOURCE" "$CASE_DIR/bootstrap.sh"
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
exit "${TASK_CLEANUP_STATUS:-0}"
MOCK
    chmod +x "$CASE_DIR/bootstrap.sh" "$CASE_DIR/remote/scripts/deploy-zero-downtime.sh" \
        "$CASE_DIR/remote/scripts/deploy/docker-cleanup.sh"
}

write_bootstrap_git() {
    cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$1" >> "${TASK_GIT_LOG:?}"
case "$1" in
    status)
        printf '%s' "${TASK_GIT_STATUS:-}"
        ;;
    fetch)
        exit "${TASK_GIT_FETCH_STATUS:-0}"
        ;;
    cat-file)
        exit "${TASK_GIT_CAT_FILE_STATUS:-0}"
        ;;
    reset)
        if [[ "${TASK_GIT_RESET_STATUS:-0}" != 0 ]]; then
            exit "$TASK_GIT_RESET_STATUS"
        fi
        mkdir -p scripts/lib
        cp "$TASK_PINNED_SOURCE/scripts/deploy-next-remote.sh" scripts/deploy-next-remote.sh
        cp "$TASK_PINNED_SOURCE/scripts/lib/release-safety.sh" scripts/lib/release-safety.sh
        chmod +x scripts/deploy-next-remote.sh
        ;;
    rev-parse)
        printf '%s\n' "$EXPECTED_COMMIT_SHA"
        ;;
    *)
        printf 'unexpected git command: %s\n' "$1" >&2
        exit 97
        ;;
esac
MOCK
    chmod +x "$CASE_DIR/bin/git"
}

run_bootstrap_case() {
    : > "$CASE_DIR/git.log"
    set +e
    (cd "$CASE_DIR/remote" && PATH="$CASE_DIR/bin:$PATH" \
        TASK_GIT_LOG="$CASE_DIR/git.log" TASK_PINNED_SOURCE="$REPO_ROOT" \
        EXPECTED_COMMIT_SHA=0123456789abcdef0123456789abcdef01234567 IMAGE_TAG=01234567 \
        CI_REGISTRY_IMAGE=registry.example.com DEPLOY_BRANCH=next \
        bash -s < "$CASE_DIR/bootstrap.sh") > "$CASE_DIR/output" 2>&1
    status=$?
    set -e
}

# Bootstrap must use the pipeline-provided bytes, acquire the host lock before
# any checkout command, and then hand off to the just-pinned helper.  The
# fixture starts with neither helper that a current accepted host lacks.
new_case bootstrap-helper-absent
setup_bootstrap_case
printf 'current_tag=RUNNING_TAG\n' > "$CASE_DIR/remote/.release-accepted"
printf 'RUNNING_TAG\n' > "$CASE_DIR/remote/.last-deploy-tag"
printf 'tag=CANDIDATE_TAG\n' > "$CASE_DIR/remote/.last-deploy-attempt"
: > "$CASE_DIR/remote/.release.lock"
lock_inode_before="$(stat -c %i "$CASE_DIR/remote/.release.lock")"
write_bootstrap_git
run_bootstrap_case
if [[ "$status" -eq 0 \
    && "$(stat -c %i "$CASE_DIR/remote/.release.lock")" == "$lock_inode_before" \
    && -e "$CASE_DIR/remote/deploy.receipt" \
    && -s "$CASE_DIR/remote/scripts/deploy-next-remote.sh" \
    && "$(head -1 "$CASE_DIR/git.log")" == status \
    && "$(sed -n '2p' "$CASE_DIR/git.log")" == fetch \
    && "$(sed -n '3p' "$CASE_DIR/git.log")" == cat-file \
    && "$(sed -n '4p' "$CASE_DIR/git.log")" == reset ]]; then
    pass "stdin bootstrap pins a helper-absent host before deployment"
else
    fail "stdin bootstrap pins a helper-absent host before deployment"
fi

# Git failures from the bootstrap are release blockers, not optional cleanup
# warnings.  Neither failure is allowed to reach the post-reset helper.
new_case bootstrap-fetch-failure
setup_bootstrap_case
write_bootstrap_git
TASK_GIT_FETCH_STATUS=71 run_bootstrap_case
if [[ "$status" -eq 71 && ! -e "$CASE_DIR/remote/deploy.receipt" \
    && ! -e "$CASE_DIR/remote/scripts/deploy-next-remote.sh" ]]; then
    pass "bootstrap fetch failure prevents checkout and deployment"
else
    fail "bootstrap fetch failure prevents checkout and deployment"
fi

new_case bootstrap-missing-commit
setup_bootstrap_case
write_bootstrap_git
TASK_GIT_CAT_FILE_STATUS=73 run_bootstrap_case
if [[ "$status" -eq 73 && ! -e "$CASE_DIR/remote/deploy.receipt" \
    && ! -e "$CASE_DIR/remote/scripts/deploy-next-remote.sh" ]] \
    && ! grep -qx reset "$CASE_DIR/git.log"; then
    pass "bootstrap commit verification failure prevents reset and deployment"
else
    fail "bootstrap commit verification failure prevents reset and deployment"
fi

new_case bootstrap-reset-failure
setup_bootstrap_case
write_bootstrap_git
TASK_GIT_RESET_STATUS=72 run_bootstrap_case
if [[ "$status" -eq 72 && ! -e "$CASE_DIR/remote/deploy.receipt" \
    && ! -e "$CASE_DIR/remote/scripts/deploy-next-remote.sh" ]]; then
    pass "bootstrap reset failure prevents deployment"
else
    fail "bootstrap reset failure prevents deployment"
fi

# A manually modified tracked checkout is an operator-owned state.  Fail
# closed before reset; untracked operational receipts remain permitted.
new_case bootstrap-dirty-checkout
setup_bootstrap_case
write_bootstrap_git
TASK_GIT_STATUS=' M scripts/deploy-zero-downtime.sh\n' run_bootstrap_case
if [[ "$status" -ne 0 && ! -e "$CASE_DIR/remote/deploy.receipt" ]] \
    && ! grep -qx reset "$CASE_DIR/git.log"; then
    pass "bootstrap refuses a dirty tracked checkout before reset"
else
    fail "bootstrap refuses a dirty tracked checkout before reset"
fi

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

# The default tag comes from the accepted receipt.  A competing operation must
# not even read that pointer until this rollback holds the host lock.
new_case rollback-default-after-lock
printf 'previous_tag=RUNNING_TAG\n' > "$CASE_DIR/.release-accepted"
cat > "$CASE_DIR/bin/awk" <<'MOCK'
#!/usr/bin/env bash
printf 'RECEIPT_READ\n' > "${TASK_RECEIPT_READ:?}"
printf 'RUNNING_TAG\n'
MOCK
chmod +x "$CASE_DIR/bin/awk"
set +e
(cd "$CASE_DIR" && TASK_FLOCK_STATUS=1 TASK_RECEIPT_READ="$CASE_DIR/receipt-read" \
    PATH="$CASE_DIR/bin:$PATH" bash ./scripts/rollback.sh) > "$CASE_DIR/rollback-output" 2>&1
status=$?
set -e
if [[ "$status" -eq 1 && ! -e "$CASE_DIR/receipt-read" ]]; then
    pass "rollback reads the default accepted pointer only after locking"
else
    fail "rollback reads the default accepted pointer only after locking"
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

# Disk cleanup may prune Docker cache only.  It must leave protected mounted
# data and release state in place; CI supplies the shared lock around it.
new_case cleanup-preserves-protected-state
mkdir -p "$CASE_DIR/volumes/postgres" "$CASE_DIR/volumes/uploads"
printf 'database bytes\n' > "$CASE_DIR/volumes/postgres/data"
printf 'upload bytes\n' > "$CASE_DIR/volumes/uploads/member.jpg"
printf 'current_tag=RUNNING_TAG\n' > "$CASE_DIR/.release-accepted"
printf 'tag=CANDIDATE_TAG\n' > "$CASE_DIR/.last-deploy-attempt"
cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${TASK_DOCKER_LOG:?}"
exit 0
MOCK
chmod +x "$CASE_DIR/bin/docker"
: > "$CASE_DIR/docker-cleanup.log"
set +e
(cd "$CASE_DIR" && TASK_DOCKER_LOG="$CASE_DIR/docker-cleanup.log" \
    PATH="$CASE_DIR/bin:$PATH" bash ./scripts/deploy/docker-cleanup.sh) > "$CASE_DIR/cleanup-output" 2>&1
status=$?
set -e
if [[ "$status" -eq 0 && -f "$CASE_DIR/.release-accepted" \
    && -f "$CASE_DIR/.last-deploy-attempt" \
    && "$(cat "$CASE_DIR/volumes/postgres/data")" == 'database bytes' \
    && "$(cat "$CASE_DIR/volumes/uploads/member.jpg")" == 'upload bytes' ]] \
    && grep -q '^image prune' "$CASE_DIR/docker-cleanup.log"; then
    pass "cleanup preserves receipts and protected volume fixtures"
else
    fail "cleanup preserves receipts and protected volume fixtures"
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
if [[ "$1" == image && "$2" == inspect ]]; then
    if [[ "${3:-}" == --format && "${4:-}" == '{{.Id}}' ]]; then
        image_ref="${@: -1}"
        image_svc="${image_ref%:*}"
        image_svc="${image_svc##*/}"
        printf 'sha256:candidate-%s\n' "$image_svc"
    fi
    exit 0
fi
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
if [[ "$1" == inspect && "$3" == '{{.Image}}' ]]; then
    id="$4"
    svc="${id#*-}"
    image_svc="$svc"
    [[ "$image_svc" == bni-worker ]] && image_svc=worker
    if [[ "${TASK_WRONG_ID_SERVICE:-}" == "$svc" ]]; then
        printf 'sha256:wrong-%s\n' "$image_svc"
    else
        printf 'sha256:candidate-%s\n' "$image_svc"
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
        TASK_HEALTH="$1" TASK_IMAGE="$2" TASK_UNHEALTHY_SERVICE="${3:-}" TASK_WRONG_ID_SERVICE="${4:-}" bash ./scripts/rollback.sh ROLLBACK_TAG) > "$CASE_DIR/output" 2>&1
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
    "deploy", "deploy-next", "rollback", "seed-modules-next", "cleanup-next-disk",
))
gate = ci["deploy-helpers-test"]
assert "bash scripts/tests/test-release-failure-paths.sh" in gate["script"]
assert "py3-yaml" in gate["before_script"][0]
assert "scripts/lib/release-safety.sh" in gate["rules"][0]["changes"]
assert "scripts/release-bootstrap.sh" in gate["rules"][0]["changes"]
for name in ("deploy", "deploy-next"):
    script = "\n".join(ci[name]["script"])
    assert "bash -s" in script
    assert "< scripts/release-bootstrap.sh" in script
    assert "./scripts/deploy-next-remote.sh" not in script
cleanup_script = "\n".join(ci["cleanup-next-disk"]["script"])
assert "git pull" not in cleanup_script
assert "flock -n .release.lock" in cleanup_script
assert "scripts/deploy/docker-cleanup.sh" in cleanup_script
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

# Matching Config.Image references still cannot justify acceptance when the
# restarted rollback worker uses a different immutable image ID.
new_case rollback-worker-wrong-id
write_rollback_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_rollback_case healthy expected "" bni-worker
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" ]]; then
    pass "wrong-ID rollback worker preserves accepted app and PPT replicas"
else
    fail "wrong-ID rollback worker preserves accepted app and PPT replicas"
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
if [[ "$1" == image && "$2" == inspect ]]; then
    if [[ "${3:-}" == --format && "${4:-}" == '{{.Id}}' ]]; then
        image_ref="${@: -1}"
        image_svc="${image_ref%:*}"
        image_svc="${image_svc##*/}"
        printf 'sha256:candidate-%s\n' "$image_svc"
    fi
    exit 0
fi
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
if [[ "$1" == inspect && "$3" == '{{.Image}}' ]]; then
    id="$4"
    svc="${id#*-}"
    image_svc="$svc"
    [[ "$image_svc" == bni-worker ]] && image_svc=worker
    if [[ "${TASK_WRONG_ID_SERVICE:-}" == "$svc" ]]; then
        printf 'sha256:wrong-%s\n' "$image_svc"
    else
        printf 'sha256:candidate-%s\n' "$image_svc"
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
        TASK_HEALTH="$1" TASK_IMAGE="$2" TASK_UNHEALTHY_SERVICE="${3:-}" TASK_WRONG_ID_SERVICE="${4:-}" bash ./scripts/deploy-zero-downtime.sh CANDIDATE_TAG) > "$CASE_DIR/output" 2>&1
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

new_case deploy-worker-wrong-id
printf 'RUNNING_TAG\n' > "$CASE_DIR/.last-deploy-tag"
printf 'PRIOR_GOOD_TAG\n' > "$CASE_DIR/.last-deploy-tag.prev"
write_deploy_docker
cat > "$CASE_DIR/bin/curl" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$CASE_DIR/bin/curl"
run_deploy_case healthy expected "" bni-worker
if [[ "$status" -ne 0 && ! -s "$CASE_DIR/docker.log" \
    && "$(cat "$CASE_DIR/.last-deploy-tag")" == RUNNING_TAG ]]; then
    pass "wrong-ID forward worker preserves accepted app and PPT pair"
else
    fail "wrong-ID forward worker preserves accepted app and PPT pair"
fi

# A preservation floor is an operator-owned host policy.  Its positive and
# negative ancestry proof uses real Git objects so a mocked exit code cannot
# turn an old rollback into an acceptable candidate.
new_case preservation-floor-real-git-ancestry
set +e
(
    set -euo pipefail
    cd "$CASE_DIR"
    git init -q
    git config user.email release-fixture@example.test
    git config user.name 'Release Fixture'
    printf 'old\n' > history
    git add history
    git commit -q -m old
    old_commit="$(git rev-parse HEAD)"
    printf 'floor\n' >> history
    git commit -aq -m floor
    floor_commit="$(git rev-parse HEAD)"
    printf 'candidate\n' >> history
    git commit -aq -m candidate
    candidate_commit="$(git rev-parse HEAD)"

    PROJECT_DIR="$CASE_DIR"
    log_info() { :; }
    log_warn() { :; }
    log_error() { :; }
    cat > "$CASE_DIR/bin/stat" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == -c && "$2" == %a ]]; then
    printf '%s\n' "${TASK_FLOOR_MODE:-600}"
    exit 0
fi
exec /usr/bin/stat "$@"
MOCK
    chmod +x "$CASE_DIR/bin/stat"
    PATH="$CASE_DIR/bin:$PATH"
    source ./scripts/lib/release-safety.sh

    # Absence leaves the historical release path untouched, even when the
    # caller has no resolvable commit reference.
    release_assert_preservation_floor nonexistent-ref

    printf 'version=1\nfloor_commit=%s\n' "$floor_commit" > .preservation-release-floor
    chmod 600 .preservation-release-floor
    release_assert_preservation_floor "$candidate_commit"
    if TASK_FLOOR_MODE=644 release_assert_preservation_floor "$candidate_commit"; then
        exit 1
    fi
    if release_assert_preservation_floor "$old_commit"; then
        exit 1
    fi
    if release_assert_preservation_floor 0000000000000000000000000000000000000000; then
        exit 1
    fi

    printf 'version=1\nfloor_commit=%s\nextra=value\n' "$floor_commit" > .preservation-release-floor
    chmod 600 .preservation-release-floor
    if release_assert_preservation_floor "$candidate_commit"; then
        exit 1
    fi

    printf 'version=1\nfloor_commit=0000000000000000000000000000000000000000\n' > .preservation-release-floor
    chmod 600 .preservation-release-floor
    if release_assert_preservation_floor "$candidate_commit"; then
        exit 1
    fi
) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -eq 0 ]]; then
    pass "preservation floor accepts only a real descendant and fails closed for invalid references"
else
    fail "preservation floor accepts only a real descendant and fails closed for invalid references"
fi

write_preservation_floor_git() {
    cat > "$CASE_DIR/bin/git" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "${TASK_GIT_LOG:?}"
ref="${@: -1}"
case "$1" in
    rev-parse)
        case "$ref" in
            'HEAD^{commit}'|'OLD_TAG^{commit}') printf '%s\n' 1111111111111111111111111111111111111111 ;;
            '2222222222222222222222222222222222222222^{commit}') printf '%s\n' 2222222222222222222222222222222222222222 ;;
            *) exit 88 ;;
        esac
        ;;
    merge-base)
        [[ "$2" == --is-ancestor ]]
        exit 1
        ;;
    *) exit 89 ;;
esac
MOCK
    chmod +x "$CASE_DIR/bin/git"
}

write_preservation_floor_env_and_docker() {
    cat > "$CASE_DIR/.env.production" <<'ENV'
printf 'ENV_SOURCED\n' > "${TASK_ENV_RECEIPT:?}"
CI_REGISTRY=registry.example.com
CI_REGISTRY_USER=fixture
CI_REGISTRY_PASSWORD=fixture
CI_REGISTRY_IMAGE=registry.example.com
ENV
    cat > "$CASE_DIR/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf 'DOCKER_REACHED\n' > "${TASK_DOCKER_RECEIPT:?}"
exit 97
MOCK
    cat > "$CASE_DIR/bin/stat" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == -c && "$2" == %a ]]; then
    printf '%s\n' "${TASK_FLOOR_MODE:-600}"
    exit 0
fi
exec /usr/bin/stat "$@"
MOCK
    chmod +x "$CASE_DIR/bin/docker" "$CASE_DIR/bin/stat"
}

# A rejected current checkout must stop the forward release before secrets are
# sourced, backup is attempted, images are pulled, or traffic can change.
new_case preservation-floor-deploy-old-head
printf 'version=1\nfloor_commit=2222222222222222222222222222222222222222\n' > "$CASE_DIR/.preservation-release-floor"
chmod 600 "$CASE_DIR/.preservation-release-floor"
write_preservation_floor_git
write_preservation_floor_env_and_docker
set +e
(cd "$CASE_DIR" && PATH="$CASE_DIR/bin:$PATH" TASK_GIT_LOG="$CASE_DIR/git.log" \
    TASK_ENV_RECEIPT="$CASE_DIR/env.receipt" TASK_DOCKER_RECEIPT="$CASE_DIR/docker.receipt" \
    bash ./scripts/deploy-zero-downtime.sh CANDIDATE_TAG) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -ne 0 && ! -e "$CASE_DIR/env.receipt" && ! -e "$CASE_DIR/docker.receipt" ]] \
    && grep -q 'merge-base --is-ancestor' "$CASE_DIR/git.log"; then
    pass "preservation floor rejects an old deploy checkout before environment or Docker operations"
else
    fail "preservation floor rejects an old deploy checkout before environment or Docker operations"
fi

# An explicit old rollback tag is equally unsafe.  It must be rejected before
# credentials or image operations rather than being treated as an operator
# override of the preservation floor.
new_case preservation-floor-rollback-old-cli
printf 'version=1\nfloor_commit=2222222222222222222222222222222222222222\n' > "$CASE_DIR/.preservation-release-floor"
chmod 600 "$CASE_DIR/.preservation-release-floor"
write_preservation_floor_git
write_preservation_floor_env_and_docker
set +e
(cd "$CASE_DIR" && PATH="$CASE_DIR/bin:$PATH" TASK_GIT_LOG="$CASE_DIR/git.log" \
    TASK_ENV_RECEIPT="$CASE_DIR/env.receipt" TASK_DOCKER_RECEIPT="$CASE_DIR/docker.receipt" \
    bash ./scripts/rollback.sh OLD_TAG) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -ne 0 && ! -e "$CASE_DIR/env.receipt" && ! -e "$CASE_DIR/docker.receipt" ]] \
    && grep -q 'merge-base --is-ancestor' "$CASE_DIR/git.log"; then
    pass "preservation floor rejects an explicit old rollback before environment or Docker operations"
else
    fail "preservation floor rejects an explicit old rollback before environment or Docker operations"
fi

# The automatic rollback path resolves the accepted receipt only after the
# lock. Its inherited default must meet the same preservation floor as a CLI
# request before an environment, registry credential, or image operation.
new_case preservation-floor-rollback-default
printf 'version=1\nfloor_commit=2222222222222222222222222222222222222222\n' > "$CASE_DIR/.preservation-release-floor"
printf 'previous_tag=OLD_TAG\n' > "$CASE_DIR/.release-accepted"
chmod 600 "$CASE_DIR/.preservation-release-floor"
write_preservation_floor_git
write_preservation_floor_env_and_docker
set +e
(cd "$CASE_DIR" && PATH="$CASE_DIR/bin:$PATH" TASK_GIT_LOG="$CASE_DIR/git.log" \
    TASK_ENV_RECEIPT="$CASE_DIR/env.receipt" TASK_DOCKER_RECEIPT="$CASE_DIR/docker.receipt" \
    bash ./scripts/rollback.sh) > "$CASE_DIR/output" 2>&1
status=$?
set -e
if [[ "$status" -ne 0 && ! -e "$CASE_DIR/env.receipt" && ! -e "$CASE_DIR/docker.receipt" ]] \
    && grep -q 'merge-base --is-ancestor' "$CASE_DIR/git.log"; then
    pass "preservation floor rejects an inherited accepted rollback before environment or Docker operations"
else
    fail "preservation floor rejects an inherited accepted rollback before environment or Docker operations"
fi

printf '\nRan %s tests, %s failures\n' "$TESTS" "$FAILS"
[[ "$FAILS" -eq 0 ]]
