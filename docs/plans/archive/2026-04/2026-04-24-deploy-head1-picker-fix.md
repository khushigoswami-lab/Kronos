# Deploy Swap-Picker `head -1` Fix — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> **Prerequisite:** Read [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) first — it covers environment setup, branch creation, pre-commit gates, MR flow, deploy watching, rollback response, and memory updates. This plan only covers what's **specific** to this fix.

**Goal:** Stop `scripts/deploy-zero-downtime.sh` from stopping the *new* container during scale-and-swap by replacing the creation-order-unreliable `head -1` picks with explicit sort-by-Created-time, so zero-downtime deploys land the new sha on every run instead of bouncing through rollback.

**Architecture:** Add one small helper `oldest_container_id <svc>` to the existing helper block in [scripts/deploy-zero-downtime.sh](scripts/deploy-zero-downtime.sh) that resolves the oldest running container ID for a compose service by inspecting `{{.Created}}` and taking the earliest. Replace the three `head -1` call sites (assert_service_image at L43, app swap at L214, ppt-service swap at L246) with calls to the helper. Cover both old-first and new-first mock orderings in [scripts/tests/test-deploy-helpers.sh](scripts/tests/test-deploy-helpers.sh) to prove the helper is ordering-independent.

**Tech Stack:** Bash, Docker Compose v2, existing handwritten test harness with a PATH-shim docker mock (pattern already used by the file).

**Plan-specific prerequisites (beyond the shared guide):**
- **git-bash or WSL** — the test harness `bash scripts/tests/test-deploy-helpers.sh` won't run under PowerShell. On the Windows dev box: `"C:\Program Files\Git\bin\bash.exe" scripts/tests/test-deploy-helpers.sh` or run inside WSL. Alternative: commit + push + let CI run the tests; don't block on local execution.
- **VM SSH is NOT required** to implement this plan. Task 5 (VM dry-run) is optional operator-side verification. If the agent doesn't have `ssh bni@192.168.2.25` access, skip Task 5 and note in the MR description: "VM dry-run deferred to user." The user runs it; the agent does not SSH.
- **Shellcheck is optional.** If not installed locally, skip that step — CI runs it.

**Context — what this fixes:**
- 2026-04-24: MR !41's first real deploy tried to land 9d64ee9. `docker compose ps -q ppt-service` in v2 is not creation-ordered; on ppt-service it returned new-first, so `head -1` stopped the new container. `assert_service_image` correctly flagged the resulting mismatch → rollback engaged (job 387 + 388). Prod stayed healthy (rollback works), but every future ppt-service deploy will hit this and require manual force-recreate.
- Workaround has been `force-recreate` over SSH (brief 2-3s downtime) — not acceptable as the steady state.

**Scope boundaries:**
- ✅ Fix the picker bug at all three `head -1` sites.
- ✅ Test both old-first and new-first compose-ps orderings.
- ❌ Do NOT touch `bni-worker` restart — it uses `up -d` only, no scale-and-swap, no picker needed.
- ❌ Do NOT add the "registry-prefix-only" pre-deploy guard mentioned in the `project_deploy_head1_bug` memory. That's a related but orthogonal concern (dev-build leakage into prod). Track separately if wanted.
- ❌ Do NOT rewrite the test harness — extend it using the same `(subshell + PATH shim)` pattern it already uses.

---

### Task 0: Worktree + branch setup

Follow [AGENT_EXECUTION_GUIDE.md §2](../AGENT_EXECUTION_GUIDE.md#2-starting-a-plan-worktree-setup) with worktree `.worktrees/deploy-picker-fix/` and branch `fix/deploy-swap-picker-head1`:

```bash
# From repo root (d:\Projects\GoGreen)
git worktree add .worktrees/deploy-picker-fix -b fix/deploy-swap-picker-head1
cd .worktrees/deploy-picker-fix
git remote -v   # expect only gitlab
npm ci          # not strictly needed for bash-only change, but keeps tooling consistent
```

This plan is **backend/infra only** (bash scripts, deploy tooling). Skip the frontend-design / ui-ux-pro-max skill invocations from [AGENT_EXECUTION_GUIDE.md §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack). Everything else (subagent-driven-development + TDD + verification-before-completion + worktrees) applies.

Expected: clean worktree with a new branch off main. No commits yet.

---

### Task 1: Write failing test for `oldest_container_id` — old-first ordering

**Files:**
- Modify: [scripts/tests/test-deploy-helpers.sh](scripts/tests/test-deploy-helpers.sh) — append a new test section before the final `echo "Ran $TESTS tests..."` at L508

**Step 1: Write the failing test**

Append this block above the final `echo` at the bottom of the test file. It mocks `docker compose ps -q` to emit two container IDs, and `docker inspect --format '{{.Created}} {{.Id}}'` to report the OLD container first (common happy path). The helper must pick the old one.

```bash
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
```

**Step 2: Run test to verify it fails**

Run: `bash scripts/tests/test-deploy-helpers.sh`

Expected: FAIL on the new test with a message about `oldest_container_id: command not found` (bash) or `pass` line absent. All pre-existing tests should still pass.

**Step 3: No implementation yet — move to Task 2 to add the second failing test first.**

The second failing test locks in the bug we're fixing (new-first ordering). Writing both tests before the helper keeps us honest that the helper handles both orderings instead of accidentally working for one.

**Step 4: No commit — end of task.**

---

### Task 2: Write failing test for `oldest_container_id` — new-first ordering (the actual bug)

**Files:**
- Modify: [scripts/tests/test-deploy-helpers.sh](scripts/tests/test-deploy-helpers.sh) — append below the Task 1 block

**Step 1: Write the failing test**

This mock emits the NEW container first from `compose ps -q` (the exact bug behaviour observed 2026-04-24). If the helper relies on `head -1` it picks new — and fails. With the proper sort it picks old.

```bash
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
```

**Step 2: Run test to verify it fails**

Run: `bash scripts/tests/test-deploy-helpers.sh`

Expected: both Task 1 and Task 2 tests fail (`oldest_container_id: command not found`). Pre-existing tests still pass.

**Step 3: No commit — end of task.**

---

### Task 3: Add the `oldest_container_id` helper in the deploy script

**Files:**
- Modify: [scripts/deploy-zero-downtime.sh](scripts/deploy-zero-downtime.sh) — insert a new helper directly below the `SVC_IMAGE` declaration at L32 and above the `assert_service_image` helper at L39

**Step 1: Write the helper**

Insert this block after L32 (`declare -A SVC_IMAGE=...`) and before the `# -- Post-swap image assertion helper ---` comment on L34:

```bash
# -- Oldest-container picker -------------------------------------------------
# `docker compose ps -q <svc>` in v2 does NOT guarantee creation-time order.
# `head -1` was picking the new container on ppt-service 2026-04-24, which
# stopped the new sha during scale-and-swap and triggered a rollback every
# deploy. Sort by .Created ascending and return the oldest container ID.
# Used by: assert_service_image (running-image inspect), app swap, ppt-service
# swap. bni-worker uses restart-only and has no picker.
oldest_container_id() {
    local svc="$1"
    local ids
    # shellcheck disable=SC2086
    ids=$(docker compose $COMPOSE_FILES ps -q "$svc")
    if [[ -z "$ids" ]]; then
        return 0
    fi
    # One `docker inspect` call with all IDs, format each as
    # "<createdISO> <id>", then plain `sort` on the ISO timestamp puts
    # oldest first. awk prints just the ID.
    echo "$ids" | xargs -r docker inspect --format '{{.Created}} {{.Id}}' \
        | sort \
        | head -1 \
        | awk '{print $2}'
}
```

**Step 2: Extend `extract_helpers` in the test file so the new helper is sourceable**

The current `extract_helpers` function at [scripts/tests/test-deploy-helpers.sh:102-108](scripts/tests/test-deploy-helpers.sh#L102-L108) emits only `SVC_IMAGE` and `assert_service_image`. The new tests need `oldest_container_id` too. Update it:

```bash
extract_helpers() {
    # Emit the SVC_IMAGE map plus both helpers needed by the tests:
    # oldest_container_id (picker) and assert_service_image (post-swap assert).
    grep '^declare -A SVC_IMAGE=' "$DEPLOY_SCRIPT"
    awk '/^oldest_container_id\(\)/,/^}$/' "$DEPLOY_SCRIPT"
    awk '/^assert_service_image\(\)/,/^}$/' "$DEPLOY_SCRIPT"
}
```

**Step 3: Run tests to verify both new tests now pass**

Run: `bash scripts/tests/test-deploy-helpers.sh`

Expected: all pre-existing tests pass + both new `oldest_container_id` tests pass (`ok  - oldest_container_id: picks old container when ps lists old-first` + the new-first variant). The "Ran X tests, 0 failures" line should show the count incremented by 2.

**Step 4: Commit**

```bash
git add scripts/deploy-zero-downtime.sh scripts/tests/test-deploy-helpers.sh
git commit -m "$(cat <<'EOF'
test(deploy): add oldest_container_id helper with both orderings

Covers the 2026-04-24 ppt-service rollback: docker compose ps -q is not
creation-ordered in v2, so head -1 picked the new container and stopped it.
oldest_container_id sorts by .Created so the swap picks the old one
regardless of compose's listing order.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Wire `oldest_container_id` into the three existing `head -1` sites

**Files:**
- Modify: [scripts/deploy-zero-downtime.sh:43](scripts/deploy-zero-downtime.sh#L43) — assert_service_image running-image inspect
- Modify: [scripts/deploy-zero-downtime.sh:214](scripts/deploy-zero-downtime.sh#L214) — app scale-and-swap
- Modify: [scripts/deploy-zero-downtime.sh:246](scripts/deploy-zero-downtime.sh#L246) — ppt-service scale-and-swap

**Step 1: Replace L43 (assert_service_image)**

Old:
```bash
    running_image=$(docker compose $COMPOSE_FILES ps -q "$svc" | head -1 | xargs -r docker inspect --format '{{.Config.Image}}')
```

New (uses the helper to resolve the oldest container, then inspects its Image):
```bash
    local oldest_ctr
    oldest_ctr=$(oldest_container_id "$svc")
    if [[ -z "$oldest_ctr" ]]; then
        log_error "$svc has no running containers — cannot assert image"
        return 1
    fi
    running_image=$(docker inspect --format '{{.Config.Image}}' "$oldest_ctr")
```

**Note on the correctness change at L43:** `assert_service_image` is called AFTER the old container has been stopped + removed, so only the new container is left. For the 1-container post-swap case, the picker is a no-op (any order works). But using the helper keeps the code uniform and resilient to a future pattern where assert is called mid-swap.

**Step 2: Replace L214 (app swap)**

Old:
```bash
# Identify and stop the OLD container (first one started = oldest)
# shellcheck disable=SC2086
OLD_CONTAINER=$(docker compose $COMPOSE_FILES ps -q app | head -1)
```

New:
```bash
# Identify and stop the OLD container via Created-time sort (NOT head -1 —
# compose ps -q is not creation-ordered in v2, see oldest_container_id).
OLD_CONTAINER=$(oldest_container_id app)
```

**Step 3: Replace L246 (ppt-service swap)**

Old:
```bash
# shellcheck disable=SC2086
OLD_PPT=$(docker compose $COMPOSE_FILES ps -q ppt-service | head -1)
```

New:
```bash
OLD_PPT=$(oldest_container_id ppt-service)
```

**Step 4: Run tests to verify nothing regressed**

Run: `bash scripts/tests/test-deploy-helpers.sh`

Expected: all tests pass (both pre-existing + the two new ordering tests). Count stays the same as after Task 3.

**Step 5: Shell-lint the deploy script**

Run: `shellcheck scripts/deploy-zero-downtime.sh`

Expected: no new warnings introduced. Pre-existing SC2086 disables stay where they are; the helper doesn't need one because `$ids` is quoted when piped and `ids=$(...)` splits naturally on newlines in the `echo "$ids" | xargs` form.

If `shellcheck` isn't installed locally, skip this step — CI runs it.

**Step 6: Commit**

Pre-commit gate (per [AGENT_EXECUTION_GUIDE.md §3](../AGENT_EXECUTION_GUIDE.md#3-per-task-pre-commit-gate)): bash change only → run the full test harness.

```bash
bash scripts/tests/test-deploy-helpers.sh   # all green, including Task 1-2 tests
git add scripts/deploy-zero-downtime.sh
git commit -m "$(cat <<'EOF'
fix(deploy): use oldest_container_id instead of head -1 for swap picker

docker compose ps -q is not creation-ordered in v2. On 2026-04-24 the
ppt-service swap stopped the new container because head -1 picked it,
triggering an unnecessary rollback. Replace the 3 head -1 call sites
(assert_service_image, app swap, ppt-service swap) with the explicit
Created-time picker.

bni-worker is unaffected — it uses up -d restart, no scale-and-swap.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Manual verification on the app VM (OPTIONAL — operator-side)

**SKIP THIS TASK if the agent doesn't have SSH access to `bni@192.168.2.25`.** Note it as "deferred to user" in the MR description (Task 6). The pre-deploy-script tests + real pipeline deploy are sufficient for correctness; this task is an extra safety check that benefits from human eyes on production.

**Files:** None — operational verification only.

**Step 1: Dry-run on the VM**

Skill: use a fresh branch + MR so CI runs the test harness. Before merging, SSH to the app VM and manually invoke the helper against the currently-running containers to prove it resolves the oldest ID:

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
export COMPOSE_FILES="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml"
# Inline the helper for an ad-hoc test:
oldest_container_id() {
    local svc="$1"
    local ids
    # shellcheck disable=SC2086
    ids=$(docker compose $COMPOSE_FILES ps -q "$svc")
    [[ -z "$ids" ]] && return 0
    echo "$ids" | xargs -r docker inspect --format '{{.Created}} {{.Id}}' \
        | sort | head -1 | awk '{print $2}'
}
for svc in app ppt-service bni-worker; do
    echo "$svc oldest = $(oldest_container_id "$svc")"
    docker compose $COMPOSE_FILES ps "$svc" --format 'table {{.Name}}\t{{.CreatedAt}}'
    echo "---"
done
```

Expected: for each service, `oldest =` matches the container whose `CreatedAt` is earliest in the table output. On single-container services (steady-state) there's one entry and the helper returns it.

**Step 2: Real deploy via the pipeline**

Merge the MR and let the deploy job run as normal. Watch for:
- `log_info "Stopping old app container $OLD_CONTAINER..."` → the container ID logged here should be the OLD one (matches what `docker ps --filter name=bni-tlr-app --format '{{.CreatedAt}}'` said was oldest before the job started).
- `assert_service_image app confirmed running registry/app:<sha>` → new sha, not previous.
- Same two checks for ppt-service.
- No `Initiating rollback to ...` line in the log.

**Step 3: If rollback triggers anyway**

Abort verification. Rollback is safe (proven on 2026-04-24). Grab the deploy job log + `docker inspect` output for both app containers + both ppt-service containers BEFORE rollback runs (they're gone after). File the mismatch — likely the helper has a subtle bug with real Docker's `.Created` format. Don't merge a "fix" to the fix without new failing tests.

**Step 4: Record the outcome in the `project_deploy_head1_bug` memory**

On success, update the memory file to note the fix landed and link the MR. On failure, keep the memory as-is and add a new section documenting what the real behaviour was.

---

### Task 6: Open the MR + watch deploy + update memory

Follow [AGENT_EXECUTION_GUIDE.md §4-§8](../AGENT_EXECUTION_GUIDE.md#4-mr-creation) for the full flow. The plan-specific bits:

**MR title:** `fix(deploy): replace head -1 with Created-time sort in swap picker`

**MR body:**
```markdown
## Why
2026-04-24 MR !41 deploy of 9d64ee9 rolled back twice (jobs 387 + 388).
Root cause: `docker compose ps -q ppt-service` in v2 is not creation-ordered,
so the script's `head -1` picked the NEW container and stopped it. The old
container kept serving, `assert_service_image` flagged the mismatch,
rollback engaged. Zero user impact but every future ppt-service deploy
hits this and needs manual force-recreate.

## What
- New helper `oldest_container_id <svc>` resolves oldest container by
  `.Created`.
- Replaces `head -1` at 3 call sites: `assert_service_image` (L43), app
  swap (L214), ppt-service swap (L246).
- bni-worker is unaffected (restart-only, no picker).
- Two new tests in scripts/tests/test-deploy-helpers.sh cover both
  compose-ps orderings.

## Verification
- [x] Local: `bash scripts/tests/test-deploy-helpers.sh` all green
- [ ] CI: pipeline green (watch `deploy-helpers` test job)
- [ ] VM dry-run (operator-side): oldest_container_id output matches
  docker CreatedAt ordering. **Deferred to user if agent lacks SSH.**
- [ ] Prod deploy: no rollback; next ppt-service deploy lands the new sha
```

**Pre-merge check:** confirm `.gitlab-ci.yml` has a job that runs `bash scripts/tests/test-deploy-helpers.sh`. If not, flag in the MR description as a CI follow-up — don't block merging.

**Deploy watch:** [AGENT_EXECUTION_GUIDE.md §5](../AGENT_EXECUTION_GUIDE.md#5-watching-the-deploy). Key success signal: deploy job logs `Zero-downtime deploy complete!` + no `Initiating rollback` line.

**If rollback triggers:** [AGENT_EXECUTION_GUIDE.md §6](../AGENT_EXECUTION_GUIDE.md#6-if-the-deploy-rolls-back). For THIS plan specifically, a rollback would mean the helper itself has a bug vs. real Docker's `.Created` format. **Do not merge a "fix to the fix" without adding a new failing test first.**

**Memory update on success** (per [AGENT_EXECUTION_GUIDE.md §8](../AGENT_EXECUTION_GUIDE.md#8-memory-update-on-success)):
1. Edit `C:\Users\Administrator\.claude\projects\d--Projects-GoGreen\memory\project_deploy_head1_bug.md` — add a line at the top: `**Status 2026-04-<date>:** RESOLVED in MR !<num> (commit <sha>). Helper `oldest_container_id` replaced all 3 head -1 sites.` Keep the rest of the file as historical context.
2. Edit `MEMORY.md` line: `- [Deploy head -1 bug](project_deploy_head1_bug.md) — RESOLVED 2026-04-<date>: oldest_container_id helper replaces head -1 at all 3 scale-and-swap sites`

---

## Out-of-scope follow-ups (do NOT fold into this MR)

1. **Registry-prefix pre-deploy guard** — assert every service's current image matches `${CI_REGISTRY_IMAGE}/*` before the swap starts. Prevents dev-builds from leaking into prod (compounded the 2026-04-24 failure because ppt-service was running a local `bni-tlr-ppt-service:latest` image). Track as its own MR.
2. **bni-worker image rotation on restart** — bni-worker's `up -d` triggers recreate when image changes, but there's no post-restart health check like assert_service_image. Separate concern.
3. **Deploy-time container inventory log** — log all container IDs + their CreatedAt at the start of a deploy job so future failures are easier to post-mortem. Small, cheap, unrelated.
