# Kickoff Prompts for Plan Execution

> **What this is:** copy-paste prompts for new Claude Code chat sessions, one per plan. Each prompt is self-contained — fresh chats don't have prior conversation context, so we have to brief the agent properly.

## Standing rule: enable Merge-When-Pipeline-Succeeds (MWPS) on every MR

So you don't have to manually merge each MR. Every kickoff already includes this discipline, but for reference, the agent should call:

```bash
TOKEN=$(cat ~/.config/gitlab/token | tr -d '[:space:]')
curl -sk -X PUT -H "PRIVATE-TOKEN: $TOKEN" \
  "https://192.168.0.25/api/v4/projects/1/merge_requests/<IID>/merge?merge_when_pipeline_succeeds=true&should_remove_source_branch=true"
```

Right after creating the MR. GitLab queues the merge for when the pipeline goes green. If the pipeline is already green, it merges immediately. Either way, no human click needed.

`glab` CLI (if installed) does the same with `glab mr merge <iid> --auto-merge --remove-source-branch`. If glab isn't on PATH, fall back to the curl above.

**`APPROVAL_CHECK_ENABLED` is currently false** in CI/CD variables (see [tds/tds-infra → gitlab/runbook.md](https://192.168.0.25/tds/tds-infra/-/blob/main/gitlab/runbook.md)) so the approval job is `allow_failure: true` and doesn't block. If you ever turn it on, agents will need to also approve from a non-author admin PAT before MWPS can go through.

## How to use

1. Open a new Claude Code session (`claude` in a fresh terminal, or new conversation in the IDE).
2. Verify CWD is `d:\Projects\GoGreen` (or change-dir there).
3. Copy the entire prompt for the plan you want to run, paste, send.
4. The agent will read the plan, the AGENT_EXECUTION_GUIDE, invoke the required skills, and execute end-to-end.

## Parallel vs sequential

**Run in parallel (different chats simultaneously) — independent worktrees, no conflicts:**
- Plan A (deploy-head1-picker-fix) ↔ Plan B (chapter-role-enum-cleanup) — touch entirely different files
- Plan A or B ↔ Plan D (seating-page Phase 1) — different surface areas

**Run sequentially:**
- Seating-page phases — Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5. Each depends on the previous.
- Monitoring rollout (Plan C) — Phase A (smoke-test + retire alert) before Phase B (VM migration). Plus Phase B is operator-heavy and largely manual.

**Do NOT run two seating phases in parallel** — they'd race on the same files in different worktrees and create merge headaches when both try to touch `prisma/schema.prisma` or `src/components/seating/*`.

---

## Plan A — Deploy swap-picker `head -1` fix

**File:** `docs/plans/2026-04-24-deploy-head1-picker-fix.md`
**Estimated time:** 1-2 hours
**Operator interventions:** Optional VM dry-run (skip if no SSH access)

### Kickoff prompt — copy below

```
You're going to execute the implementation plan at:
d:\Projects\GoGreen\docs\plans\2026-04-24-deploy-head1-picker-fix.md

Before starting:
1. Read d:\Projects\GoGreen\docs\AGENT_EXECUTION_GUIDE.md fully — it covers
   environment, worktree, pre-commit gates, MR flow, deploy watching, memory updates.
2. Read the plan in full.

For execution, invoke the following skills via the Skill tool BEFORE writing any code:
- superpowers:using-git-worktrees
- superpowers:subagent-driven-development
- superpowers:test-driven-development
- superpowers:verification-before-completion

This plan is BACKEND/INFRA only (bash scripts + bash test harness). Skip the
frontend-design and ui-ux-pro-max skills.

Operate autonomously per the plan. Make reasonable assumptions for routine
decisions. STOP and ask if any of these are true:
- A prerequisite is missing
- A verification step has ambiguous output
- CI fails for non-obvious reasons
- The plan's assumptions have drifted from current repo state

The deploy is a real production system. Follow the plan strictly. Use git-bash
or WSL for the bash test harness — PowerShell will not run #!/usr/bin/env bash.

Branch: fix/deploy-swap-picker-head1
Worktree: .worktrees/deploy-picker-fix/

Begin Task 0 now.
```

---

## Plan B — ChapterRole enum cleanup

**File:** `docs/plans/2026-04-24-chapter-role-enum-cleanup.md`
**Estimated time:** 2-3 hours (single-MR path)
**Operator interventions:** Local Docker for Postgres, post-deploy smoke (you save a member)
**Frontend skills:** YES — touches MemberForm.tsx; sanity-check the form layout after field removal

### Kickoff prompt — copy below

```
You're going to execute the implementation plan at:
d:\Projects\GoGreen\docs\plans\2026-04-24-chapter-role-enum-cleanup.md

Before starting:
1. Read d:\Projects\GoGreen\docs\AGENT_EXECUTION_GUIDE.md fully.
2. Read the plan in full.

Invoke the following skills via the Skill tool BEFORE writing any code:
- superpowers:using-git-worktrees
- superpowers:subagent-driven-development
- superpowers:test-driven-development
- superpowers:verification-before-completion
- frontend-design:frontend-design  (UI is touched — MemberForm.tsx field removal)
- ui-ux-pro-max  (sanity-check Status field doesn't look orphaned after Chapter Role goes away)

This plan does a destructive Prisma migration on the Member table. The plan
header has a deploy-window risk note — read it. Default to single-MR (faster);
if you sense increased risk, fall back to the two-MR split documented in the plan.

Operate autonomously. STOP and ask if:
- The destructive migration generates anything unexpected (extra column rename,
  constraint drop, etc.)
- Production smoke test (saving a test member) errors after deploy
- CI fails for non-obvious reasons

Local Postgres needed: docker compose up -d db.

Branch: chore/drop-chapter-role-enum
Worktree: .worktrees/drop-chapter-role/

Begin Task 0 now.
```

---

## Plan C — Monitoring rollout completion (full agent autonomy)

**File:** `docs/plans/2026-04-24-monitoring-rollout-completion.md`
**Estimated time:** Phase A: ~1 hour. Phase B: 4-6 hours active work + 48h observation window.
**User interventions:** Approval only for destructive ops (decommissioning old stack) + "ok to proceed past observation" check-in.

### Kickoff prompt — copy below

```
You're orchestrating the FULL implementation of:
d:\Projects\GoGreen\docs\plans\2026-04-24-monitoring-rollout-completion.md

Both phases. One chat. You coordinate; subagents do every task. Maximum
autonomy — only stop the user for the strictly listed checkpoints below.

Read d:\Projects\GoGreen\docs\AGENT_EXECUTION_GUIDE.md, the plan, AND
d:\Projects\Hyper-V\monitoring-vm-setup-guide.md fully before starting.

YOUR ROLE — orchestrator only. DO NOT WRITE CODE OR RUN COMMANDS YOURSELF.

Skill discipline — invoke via Skill tool at startup (mandatory):
- superpowers:using-git-worktrees
- superpowers:subagent-driven-development
- superpowers:test-driven-development
- superpowers:verification-before-completion

Each implementer subagent's prompt MUST instruct it to invoke its own
skill stack: superpowers:test-driven-development +
superpowers:verification-before-completion. (No frontend skills — this plan
is infra-only.)

You have the following ACCESS — assume it works, dispatch subagents
to use it directly. Do NOT bounce commands to the user:
- Bash: SSH to bni@192.168.2.25 (App VM) and to the GitLab VM (192.168.0.25)
  via the operator's existing SSH keys at ~/.ssh/. Run any non-destructive
  command directly (curl, docker compose ps, docker logs, sudo systemctl status).
- PowerShell: full Hyper-V cmdlets (Get-VM, New-VM, Set-VMFirmware, etc.)
  for the new monitoring VM provisioning per the setup guide.
- Telegram API: agent can curl https://api.telegram.org to verify alerting.
- Tailscale: assume `tailscale` CLI is on PATH where needed.
- GitLab API via curl + token at ~/.config/gitlab/token (OR $GITLAB_TOKEN env var):
  for MR creation, AUTO-MERGE (MWPS) enabling, pipeline polling. Always set MWPS
  on every MR so the user doesn't have to manually merge.

Sequential phase execution:
- Phase A first (Tasks 1-3): smoke-test alerting + retire legacy disk-alert
  + commit ops handoff updates. End-to-end agent-driven.
- Phase B after (Tasks 4-10): provision new Debian 13 VM on TDSSERVER E: drive
  per the Hyper-V setup guide, rsync monitoring data, switch over,
  decommission old stack, finalize docs.

The Debian 13 ISO is at: C:\Users\Administrator\Downloads\debian-13.4.0-amd64-netinst.iso

STOP and ask the user ONLY for:
1. Final approval BEFORE running the OLD-STACK DECOMMISSION step (Task 9).
   This is destructive — drops the running monitoring containers + their data
   on the GitLab VM. Show the user a one-line summary of what's about to
   happen and ask them to confirm "go".
2. "Proceed past 48-hour observation?" — after Task 8 starts the observation
   period, dispatch a verification subagent to do the daily checks. After
   ~48 hours of clean operation, ask the user "observation period clean,
   proceed to decommission?" before dispatching Task 9.
3. CI failures with non-obvious cause.
4. SSH command unexpectedly fails (e.g., key auth refused, host unreachable)
   — investigate once, then ask if blocked.

Do NOT stop for:
- Routine command execution (just dispatch a subagent to run it via Bash)
- Provisioning the new Debian VM (it's additive, non-destructive)
- Rsync (non-destructive)
- Doc edits, MR creation, memory updates

Worktree assignments (one per task batch):
- Doc-only edits (Phase A Tasks 1-3, Phase B Tasks 7+): use small ad-hoc
  branches; no need for full .worktrees folder for doc-only changes.
- Phase B VM provisioning + data migration: drive directly via subagents,
  no worktree needed (the work is on the VM, not in the repo).

Context budget discipline:
- Subagent summaries terse — one paragraph max per task return.
- DO NOT accumulate command output in your context. Dispatch a subagent,
  get a summary, move on.

Report to the user at:
- Phase A complete (all 3 tasks done)
- Phase B Task 6 complete (new VM running, targets all UP)
- Phase B Task 8 starts (begin observation period)
- Phase B Task 8 ends (observation clean — request decommission approval)
- Phase B Task 10 done (everything closed, memory + docs updated)

Begin: read both plan + setup guide + AGENT_EXECUTION_GUIDE, then dispatch
the Phase A Task 1 implementer subagent (smoke-test alerting on GitLab VM).
```

---

## Plan D — Seating page (full orchestrator, all 5 phases)

**File:** `docs/plans/2026-04-24-seating-page.md`
**Estimated time:** Whole plan: ~30-40 hours of subagent work, paced over 1-2 weeks while waiting on CI + deploys.
**User interventions:** UI design feedback (after Phase 3 visual lands), explicit approval before Phase 5 retires the legacy SeatingArrangement table (deferred separate MR anyway), nothing else.

### Kickoff prompt — copy below

```
You're orchestrating the FULL implementation of:
d:\Projects\GoGreen\docs\plans\2026-04-24-seating-page.md

All 5 phases. One chat. You coordinate; subagents do every task. Maximum
autonomy.

Read d:\Projects\GoGreen\docs\AGENT_EXECUTION_GUIDE.md and the plan in full
before starting. Then DO NOT WRITE CODE OR RUN COMMANDS YOURSELF.

YOUR ROLE — orchestrator only:
- Dispatch one implementer subagent per plan task
- Dispatch reviewer subagents (spec + code quality) per task
- Read terse summaries (NOT code)
- Coordinate phase boundaries (Phase N must merge + deploy before Phase N+1 starts)
- Report progress to the user at phase boundaries (NOT per-task)

Skill discipline — invoke via Skill tool at startup (mandatory):
- superpowers:using-git-worktrees
- superpowers:subagent-driven-development
- superpowers:test-driven-development
- superpowers:verification-before-completion
- superpowers:dispatching-parallel-agents (for parallel tasks within a phase)

EACH IMPLEMENTER SUBAGENT'S PROMPT MUST INSTRUCT IT to invoke (via Skill tool)
its own subset of:
- superpowers:test-driven-development     (always)
- superpowers:verification-before-completion (always)
- frontend-design:frontend-design         (REQUIRED for Phase 3 + Phase 4 only)
- ui-ux-pro-max                           (REQUIRED for Phase 3 + Phase 4 only)

The kickoff prompt for each subagent should explicitly say "invoke skills X
+ Y + Z via the Skill tool BEFORE writing any code".

You have the following ACCESS — assume it works, dispatch subagents to use
it directly. Do NOT bounce work to the user:
- Bash: SSH to bni@192.168.2.25 for the post-deploy migration script run
  (Phase 1 finalization step). Non-destructive.
- Local Docker: docker compose up -d db for local Prisma work in any phase
- npm + npx prisma + git: full toolset for code commits, MRs, etc.
- GitLab API via curl + token at ~/.config/gitlab/token (OR $GITLAB_TOKEN env var):
  for MR creation, AUTO-MERGE (MWPS) enabling, pipeline polling, merging.
  Always set MWPS on every MR via the PUT /merge_requests/:iid/merge endpoint with
  merge_when_pipeline_succeeds=true&should_remove_source_branch=true so the user
  doesn't have to manually merge.

Worktree per phase (cleaned up after each merge):
- Phase 1: .worktrees/seating-data-model/      (branch feat/seating-data-model)
- Phase 2: .worktrees/seating-api/             (branch feat/seating-api)
- Phase 3: .worktrees/seating-ui-base/         (branch feat/seating-ui-base)
- Phase 4: .worktrees/seating-ui-smart/        (branch feat/seating-ui-smart)
- Phase 5: .worktrees/seating-ppt/             (branch feat/seating-ppt)

Sequential phase dependency — DO NOT VIOLATE:
Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5
Each phase: implementer subagent(s) finish → reviewer subagents pass →
MR opens → CI green → merge to main → post-deploy verification → next phase.

Within a phase, dispatch parallel implementer subagents when tasks touch
INDEPENDENT files; sequential when files overlap. Inside Phase 1 the tasks
are mostly sequential (schema → migration → data migration script → tests).
Inside Phase 2 the API task groups (CRUD, publish, avoidance, randomize,
layout-defaults) can run in parallel since each subagent owns its own
file set. Phase 3 components can also run partly parallel.

Visual reference for Phase 3 + 4:
d:\Projects\GoGreen\docs\design\2026-04-24-seating-page-mockup.html
Implementer subagents for those phases MUST read the mockup before coding.
Match the mockup's aesthetic; use the existing app's theme tokens
(CSS vars in globals.css) rather than inventing new colors.

STOP and ask the user ONLY for:
1. After Phase 3 ships and the user can SEE the deployed UI: explicit "any
   visual changes needed before Phase 4?" check-in. ONE message — don't
   block on it; if user says "looks fine, proceed" run Phase 4 immediately.
2. CI failures with non-obvious cause.
3. Production smoke test failure post-deploy.
4. An implementer reports a destructive operation about to run that
   wasn't explicitly anticipated by the plan.
5. The plan's assumptions have drifted (file moved, dep removed, etc.).

Do NOT stop for:
- Routine plan steps (just dispatch the subagent)
- Local Docker / Prisma operations
- Post-deploy migration script run (it's idempotent + non-destructive)
- UI design micro-decisions (subagent picks reasonable defaults from the mockup)
- MR creation, CI watching, merge

Context budget discipline:
- Subagent summaries terse — one paragraph max per task return.
- If a subagent dumps code at you, summarize it yourself in 3 lines and
  continue. Do NOT let the orchestrator's context fill with code.

Report to the user ONE message per phase boundary:
- "Phase 1 merged + deployed + migration script run on prod. Starting Phase 2."
- "Phase 2 merged + deployed. Starting Phase 3 (UI work)."
- "Phase 3 merged + deployed. Visual is live at /seating — please check;
  any changes before Phase 4? (Default: proceed in 24h if no reply)"
- "Phase 4 merged + deployed. Starting Phase 5 (PPT integration)."
- "Phase 5 merged + deployed. All 5 phases complete. Final memory + docs
  updates done. Done."

Begin: read AGENT_EXECUTION_GUIDE + the plan + the design mockup, then
dispatch the Phase 1 Task 0 (worktree setup) implementer subagent.
```

---

## Tips

- **Always start a new chat per plan/phase.** Old chats accumulate context that bloats the context window and may confuse the agent about which plan is active.
- **Run them in parallel where independent** (Plan A + Plan B + Plan D Phase 1 = 3 simultaneous chats, all in different worktrees, no conflicts).
- **Watch for STOP triggers.** The kickoff prompts list when the agent should pause. If they pause, they need your input — don't expect them to resume autonomously.
- **Memory updates land at the end** of each plan. Verify the relevant memory file is updated when the plan closes (or remind the agent if missed).
- **Worktree cleanup happens after merge.** Per AGENT_EXECUTION_GUIDE §2: `git worktree remove .worktrees/<topic>` and `git branch -d <branch>` once each plan ships. The agent will do this; verify it happened.
