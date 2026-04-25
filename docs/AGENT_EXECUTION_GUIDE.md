# Agent Execution Guide

> **Purpose:** shared operational scaffolding for every plan in this folder. Plans describe **what** to build; this guide describes **how** to build + ship it in this repo. Plans should reference this document instead of duplicating scaffolding.

If anything in a specific plan conflicts with this guide, the plan wins — but say so explicitly in the plan.

---

## 1. Environment prerequisites

- **Node**: 20+, npm 10+. The package sets `"next": "16.1.1"` and `"@prisma/client": "5.22.0"` — don't upgrade ad-hoc.
- **Docker**: 24+, Docker Compose v2 (commands use `docker compose`, not `docker-compose`).
- **Prisma**: use `npx prisma` from the devDependencies — don't install globally.
- **`glab`** CLI authenticated via `~/.config/glab-cli/config.yml` OR `GITLAB_TOKEN` env var.
- **Windows host (developer environment)**: bash scripts must run under git-bash (`C:\Program Files\Git\bin\bash.exe`) or WSL. PowerShell will not execute `#!/usr/bin/env bash` correctly.
- **Repo root**: `d:\Projects\GoGreen` (adjust if worktree).
- **Main branch**: `main` on remote **`gitlab`** only. There is no `origin` — the old GitHub mirror was removed. Do not re-add.
- **GitLab CE**: `https://192.168.2.30`, project id 1, self-signed TLS (every `curl` must use `-k`).
- **Memory root** (for post-success updates): `C:\Users\Administrator\.claude\projects\d--Projects-GoGreen\memory\`.

---

## 2. Starting a plan (worktree setup)

**Worktrees are the default for all non-trivial work** so Sasha can run multiple parallel workstreams without branch-switching interference. The repo's `.gitignore` already covers `.worktrees/`, and the existing convention is `.worktrees/<topic-kebab>/` inside the repo root.

```bash
# From the repo root:
git worktree add .worktrees/<topic-kebab> -b <branch-name>
cd .worktrees/<topic-kebab>
git remote -v   # expect: gitlab (fetch) / gitlab (push), nothing else
npm ci          # clean install from lockfile
```

Examples of existing worktrees (as of 2026-04-24): `.worktrees/A-person-templates/`, `.worktrees/deploy-and-disk-hardening/`. Use a similar short kebab-case topic name.

Branch naming convention: `fix/<topic>`, `feat/<topic>`, `chore/<topic>`, `refactor/<topic>`, `test/<topic>`, `docs/<topic>`, `ci/<topic>`. Match the scope of the primary commit type. The worktree folder name and the branch name don't need to match exactly — worktree = short & memorable, branch = conventional-commits-style.

**Only skip the worktree** for a true one-liner fix (typo, comment-only, version bump). Everything else gets its own worktree.

When the plan is fully merged + deployed, clean up the worktree:
```bash
cd <repo-root>
git worktree remove .worktrees/<topic-kebab>
git branch -d <branch-name>   # -d (safe), not -D (forced) — should succeed since branch is merged
```

---

## 2a. Required execution skills (the "full stack")

For any non-trivial plan, Claude must run these four skills together — they're complementary, not optional:

1. **`superpowers:subagent-driven-development`** — orchestrates one fresh implementer subagent per plan task, then a two-stage review (spec compliance + code quality) before the task is marked complete. Keeps context isolated and catches "looks-like-it-works" mistakes before the next task starts.
2. **`superpowers:test-driven-development`** — inside each implementer subagent, tests are written before implementation. Failing-first-then-passing loop. Prevents the "silently broken test" class of bugs.
3. **`superpowers:verification-before-completion`** — before claiming any task complete, run the full pre-commit gate (§3) and confirm green. Evidence before assertions. Never "it should work."
4. **`superpowers:using-git-worktrees`** — already covered in §2 above. The skill provides the fine-grained safety rails (clean-state check, upstream-behind detection).

This stack is the user's explicit standing preference (see memory `feedback_execution_workflow`), not per-plan opt-in. Don't drop any of them without explicit user direction.

**For frontend-involved plans, add two more:**

5. **`frontend-design:frontend-design`** — creates distinctive, production-grade UIs. Invoke at the design stage before writing any React/component code.
6. **`ui-ux-pro-max`** — design intelligence covering styles, palettes, font pairings, layouts, shadcn/ui integrations. Use for pattern lookups during component builds.

A plan "involves frontend" if it touches `src/app/**`, `src/components/**`, `tailwind.config.*`, any `.tsx` file that renders UI, or any design system concept (colors, spacing, typography). If in doubt, treat it as frontend-involved and invoke both.

---

## 3. Per-task pre-commit gate

Before every `git commit` in a plan task, run the relevant subset:

| Change touches… | Commands |
|-----------------|----------|
| TypeScript / React | `npm run lint && npx tsc --noEmit` |
| Tests (*.test.ts, *.spec.ts) | + `npm run test:unit` |
| Server/client boundary, API routes | + `npm run build` |
| Python (`ppt-service/`) | `python -m compileall ppt-service/` |
| Docker Compose files | `docker compose config -q` |
| Bash scripts (`scripts/*.sh`) | `bash <script>` under git-bash or WSL |
| Prisma schema | `npx prisma validate && npx prisma format` |

If a check fails: **fix the root cause, re-stage, commit**. Never use `--no-verify` or `--no-gpg-sign`. If a hook says the file is broken, it's broken — don't suppress it.

Commit message format: conventional commits (`fix(scope): …`, `feat(scope): …`). Always end with `Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>` via HEREDOC.

---

## 4. MR creation

```bash
git push -u gitlab HEAD:<branch-name>
glab mr create \
  --source-branch <branch-name> \
  --target-branch main \
  --title "<concise title under 70 chars>" \
  --description "$(cat <<'EOF'
## Why
<problem statement — link incident/memory/issue if applicable>

## What
<bulleted list of changes>

## Verification
- [x] Local: lint + typecheck + tests green
- [ ] CI pipeline green
- [ ] Deploy lands without rollback
- [ ] <plan-specific smoke>

EOF
)"
```

**GitLab CE approval quirk**: CE has no native approval rules API. The repo uses a `check-approvals` CI job.
- If CI fails with "Approvals: 0 / 1" and you (the agent's git user) are the MR author, the approval was silently filtered out. Ask the user to approve from a non-author account (admin-minted root PAT exists per memory).
- If `APPROVAL_CHECK_ENABLED` is not set to `"true"`, the approval job is `allow_failure: true` — merge proceeds anyway.

**Do NOT merge your own MR directly.** Wait for the user or CI to merge. If the user explicitly says "go ahead, merge it," then `glab mr merge <iid> --squash=false` is fine.

---

## 5. Watching the deploy

On merge to main, the pipeline auto-triggers:

```bash
glab ci view                     # interactive TUI
glab pipeline status --wait      # blocks until finished
glab pipeline list --per-page 5  # recent runs
```

Jobs in order: `build` → `build-worker` → `deploy`. The `deploy` job SSHes to `bni@192.168.2.25` and runs `scripts/deploy-zero-downtime.sh <sha>`.

**Success signal** in deploy job logs: `Zero-downtime deploy complete! IMAGE_TAG=<sha>`.

**Rollback signal**: `Initiating rollback to <prev-tag>`. If you see this, the deploy did not land — see section 6.

---

## 6. If the deploy rolls back

Rollback itself is safe (verified 2026-04-24). Prod stays healthy on the previous sha. The rollback script reverts the running image; you don't need to intervene for safety.

But you DO need to diagnose before retrying:

1. Grab the full deploy job log: `glab ci trace <pipeline-id>` or the job's Raw log.
2. Search for failure patterns:
   - `post-swap image assertion failed` — container picker stopped the wrong one, or the new image never landed. Check `oldest_container_id` output and the service's actual `docker compose ps` state.
   - `Smoke test failed after 5 attempts` — new sha's `/api/health` didn't respond. App-level bug; revert or fix in a follow-up MR.
   - `Disk is X% full` — pre-deploy free-space gate. Run `./scripts/deploy/docker-cleanup.sh` on the VM (via user), or set `FORCE_DEPLOY=1` for a known-safe emergency deploy.
3. **Do not retry the same commit** without a diagnosed cause. Rollback is the expected path for a bad deploy; the fix is a new commit, not a re-run.

If the rollback itself fails (exit code 2), prod is in a bad state. **Stop immediately and alert the user.** Do not improvise.

---

## 7. Post-deploy verification

Always:
```bash
curl -sf https://kronos.letsdoitsmartly.com/api/health
# expect: 200 OK with {"status":"ok"}
```

UI-level smoke tests (Members form, PPT generation, etc.) require browser access the agent doesn't have. Describe the smoke steps in the plan; the user runs them and reports back.

---

## 8. Memory update on success

Once the deploy is green and any plan-specific verification passes:

1. If the plan resolved a pending item, update the linked memory file at `C:\Users\Administrator\.claude\projects\d--Projects-GoGreen\memory\<file>.md`. Mark it "RESOLVED" with date rather than deleting — historical context is useful.
2. Update the one-line entry in `MEMORY.md` to match.
3. **Do not create new memory** for things already in git log or the plan file itself. Commits and plans are the source of truth for what shipped. Memory is for cross-session context (preferences, non-obvious constraints, ongoing project state).

---

## 9. When in doubt, STOP

Stop and ask the user if any of these are true:
- A prerequisite is missing (no `glab`, no Docker, wrong remote, etc.)
- A verification step's outcome is ambiguous
- A destructive operation is about to run without explicit authorization (DB migration rollback, force-push, image deletion, `docker compose down -v`)
- CI is failing and the failure isn't obviously the agent's code change
- The plan's assumptions have drifted from current repo state (a file it references no longer exists, line numbers are off by dozens)

**Never**:
- Modify deploy scripts to "work around" a failure — root-cause it
- Run destructive DB operations without user confirmation
- Merge an MR with a failing CI job
- Push to `main` directly — always via MR
- Amend or force-push a commit that has already been merged

The user's standing preferences: "prevent, don't just alert" and "verify end-to-end before claiming done." Both are in memory under `feedback_active_prevention` and `feedback_deployment`. Default to caution over cleverness.
