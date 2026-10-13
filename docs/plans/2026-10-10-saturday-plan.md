# Saturday 10 Oct 2026 plan: release R2, then Track A (to `next`) and Track B (branch only)

> **Written:** 10 Oct 2026, about 01:00 IST (owner corrections of about 00:45 applied). **Revised:** the same morning after Astra's adversarial review (ten findings and seven claim corrections; every finding is answered in section 11 "Review disposition"). **Status:** planning only. Nothing starts until the owner says "build" on Saturday.
> **Code read at:** `gitlab/next` `753b5e4f` (merge of !389, 00:28 IST). `gitlab/main` is `35d44b3b` (R1). Code facts below are cited as `path:line` at `gitlab/next` and read with `git show gitlab/next:<path>`. Anything not confirmed is marked **unverified**. **`753b5e4f` is the newest `next` that existed when this was written; it is not assumed to be the frozen candidate `F` (see 4.2A).**
> **Inputs:** [task triage v3](2026-10-09-ppt-task-triage.md) (A, B, C, D), [Friday waves](2026-10-09-ppt-friday-waves.md), [Phase 1](2026-10-09-ppt-phase1-change-plan.md), [Phase 2](2026-10-09-ppt-phase2-change-plan.md), [Phase 3](2026-10-09-ppt-phase3-change-plan.md), [gap specs](2026-10-09-ppt-gap-specs.md), [dependency and file map](2026-10-09-ppt-dependency-file-map.md), and the night files `artifacts\ppt-friday-20261009\night-freeze\FRESH-CHAT-BRIEF.md`, `FRESH-PROGRESS.md`, `SUMMARY.md`.
> **State of the night files (re-read at about 01:10 IST):** `SUMMARY.md` is the old 18:58 one (history only). `FRESH-PROGRESS.md` now runs to about 01:05 IST: !396, !397 and !389 are merged and deployed at `753b5e4f`, login smoke passed, the F02 gate passed, **but the F07 sponsor-import check FAILED on staging (HTTP 500 on the preview, `DOMMatrix is not defined` in the pdf-parser module) and a fix on `night/f07-runtime-1` was only started**; the freeze deck and the new `SUMMARY.md` do not exist. So the frozen candidate `F` may be a later SHA and the seven checks are mostly not done. Section 4.2A is the recovery plan; wherever this plan says "`F`" it means the SHA named by a **completed** freeze.
> **Short names:** `ORC` = the Codex orchestrator chat (Astra). `SB` = a Codex Sol 6.1 builder (edit only). `CL` = Claude main session. `CR` = a Claude-side read-only worker (Sonnet, Haiku, Sol read, Astra read). `F` = the frozen `next` commit from `SUMMARY.md`.

---

## 0. The answer in one page

**Three pieces of work, in this order.**

| Piece | What | Count | Where it lands | Time |
|---|---|---|---|---|
| **Morning release track** | Khushi's PowerPoint walkthrough of the frozen candidate; K04 conversion on staging (taken **after** the walkthrough's data edits, rehearsed and undone before any behavioural edit, then kept); N02 built if feasible; fix loop; **R2** released by the owner | 13 walkthrough rows (W1 to W13, typed as code, data, observation and conditional rows), 1 build (N02), 1 data operation set (K04), 1 owner data decision (Deepak) | `main` (fast-forward to the newest all-PASS `next` SHA) | 10:00 to 14:00, last merge cycle starts 12:00, R2 pushed at 13:30 or not today, live by 14:00 |
| **Track A** | Small fixes and checks, merged to `next`, candidate for **R2.1** | **19 items**: M09 (1), stat icon picker (1, conditional), 10 check-only items, 4 flaky tests (the 3 asked for plus the AdminVouchers test, which failed on Friday), !393 (1), plus A-DOC (stale staging host in two runbooks and the stale rollback option in `docs/DEPLOYMENT.md`) and A-HARNESS (promote the reviewed acceptance harness into the repo, Sunday). That is 17 asked for and 2 added. Item 0, if needed, is the revert of a failed post-`F` merge | `next` (one MR at a time, 8 merge cycles planned on Saturday) | After R2, Saturday 14:00 to about 19:30, the rest on Sunday and Monday. Hard cut Tue 12:00 |
| **Track B** | K04-UI Delete-all and Undo; T13 Showrunner permissions with self-assignment limits; T14 central Global and India stats with icons; Phase 3 M0 and M1 | **5 items** | Branch `build/after-wed` only. Merged into `next` Thu 15 Oct at the earliest | After R2, Saturday 14:30 to 21:00 |

**Who works.** One Codex orchestrator (`ORC`, does all git and all merges). Up to **3 Codex Sol 6.1 builders** (edit files only). Up to **2 read-only Claude-side workers**. Maximum 5 workers at once. **No Gemini and no agy.** Claude main (`CL`) plans, reviews, tracks status and writes steering messages. It does not build, push or merge.

**Saturday timetable (IST).**

| Time | Event |
|---|---|
| 07:30 | Owner starts a fresh Codex chat with the brief (Appendix A = `SATURDAY-CHAT-BRIEF.md`). `ORC` pre-flight (P1 to P14) and, if the night did not finish it, **freeze recovery** (4.2A) |
| 09:30 | Gate G0 (G0-K for Khushi, G0-B for builders). Owner decisions D1 to D4 answered. If G0-B is green `ORC` starts N02 (SB-1) and the flaky-test fixes (SB-2, test files only, held until after R2). `CR` starts the check-only evidence batch |
| 10:00 | Khushi starts the walkthrough (data-changing rows W1, W5, W2 first) |
| about 11:05 | Staging K04 window opens once Khushi has finished the data-changing rows: fresh report, apply, compare, **rollback and re-apply**. Her behavioural W11 follows at 12:00 |
| **12:00** | **Last merge-cycle start for R2** (N02 or a FAIL fix). A cycle is 40 minutes, so nothing later can be verified before the cut |
| 13:00 | **R2 cut-off.** R2 SHA chosen: the newest all-PASS SHA. Nothing is reverted on the critical path |
| 13:05 to 13:25 | Owner runs the before snapshots; `ORC` proves the F02 inverse; R2 pack reviewed |
| 13:25 to 13:30 | Owner pushes R2 (or the late rule applies: not today) |
| about 14:00 | **R2 live.** Post-release checks run. `next` unfreezes only after the production deploy succeeded and PC-1 passed |
| 14:05 at the earliest | First Track A merge (flaky-test fixes, test files only) |
| 14:30 | Track B starts on `build/after-wed` |
| 21:00 | Stop line: no new work starts. Branches pushed and rebased. Monday checklist written |
| 22:00 | All workers stopped (whole process trees), ledger closed |

**Merge fallback.** `ORC` merges, one MR at a time, as the owner authorised on Friday night. If a merge action is blocked, `ORC` stops, asks once, and waits (it does not try an equivalent action). The owner then clicks **Merge** on that MR in GitLab, on the exact head SHA the MR shows. Claude never merges.

**Open owner decisions (section 9, 14 in all; those needed before 10:00 are marked there):** K04 convert 9 or all 15; Deepak's exact BNI surname or skip; N02 go or no-go; merge authority for Saturday; protect `next` against direct pushes; the channel for Khushi's verdicts; Khushi's hours (including a Saturday production window and Monday from 10:00); the DB route for the K04 tool; stat icon picker yes or no after Khushi looks; T13 self-assignment limits; credential rotation; Sunday work; the Tuesday and Wednesday tester windows with the lock-failure response; the late rule.

**What changed after Friday** (section 2 has all 19 lessons): one ledger and no merge without a verdict on its own deploy; every stop names who unblocks it; a two-part gate G0 at 09:30; retry-once for flaky tests and fixing the four flakes first; CI is the full gate and workers never touch git; an owner SQL list with times.

**What changed after Astra's review** (section 11 answers each point): the freeze is no longer assumed; the last merge cycle starts at 12:00 and nothing is reverted on the critical path; K04 is applied after the data-changing walkthrough rows and rehearsed before behavioural edits; the F02 inverse is proved before the push and a recovery revert goes through `next`; R2 is selected from a commit-to-evidence manifest; Khushi is the only tester from 10:00 on every day; Wednesday has timed receipts.

---

## 1. Who does what (owner rules, binding, corrected 10 Oct)

### 1.1 Roles

| Role | Who | Does | Never does |
|---|---|---|---|
| **Orchestrator `ORC`** | The owner's Codex chat "Astra", a **fresh** chat started from Appendix A (`SATURDAY-CHAT-BRIEF.md`) | All git writes: worktrees, rebases, conflict continuation, pushes, MR creation, merges. Starts and stops workers. Runs the gates. Runs staging scripts with the test logins. Writes evidence and the ledger | Writes application code itself, **including resolving the contents of a merge conflict** (a Sol builder does that, `ORC` does the git around it; see 5.4). Touches production or `main`. Starts manual CI jobs |
| **Builders `SB`** | Codex Sol 6.1 xhigh through Agent Hub: `python C:/Users/Administrator/.agent-hub/agentrun.py run --use sol61 --effort xhigh --access edit --cwd <worktree> --label <label> --task-file <brief>` | Edit files and run tests inside their own worktree | Any git write (the Windows sandbox cannot write the git index; Friday proved it). Network. Staging. Production |
| **Reviewers `CR`** | Astra ultra: `--use astra --effort ultra --access read`. Sol read: `--use sol61 --effort xhigh --access read`. Claude Sonnet and Haiku through the Agent tool | Read-only review, evidence analysis of decks and logs, status checks | Edit the repo. Read `.secrets`. Touch staging or production |
| **Claude main `CL`** | This session | Planning, review, status, steering messages for the Codex chat | Build, push, merge. Touch staging, production or `.secrets` |
| **Khushi** | Only human tester, **from 10:00 on every day** (Saturday, Monday, Tuesday, Wednesday). Nobody else stands in as tester | PowerPoint and staging checks, PASS or FAIL with a note. On production she only **looks**: she opens decks the owner generated (4.10) | Merge. Release. Change production data. Generate or edit anything in production |
| **Owner** | Sasha | Decisions. R2 push. Production data steps and production deck generation. Production checks with `C:\Users\Administrator\prod-checks\run.bat <file.sql>` | |

**Limits.** At most **3 Sol edit workers** at once (Friday cap) and **2 read-only workers**: **5 in total**. No agy, no Gemini, no Sonnet or Haiku builders. A worker with no new event for **20 minutes** is stalled: `ORC` kills its whole process tree, records it, and restarts the same brief once (rule L12 in section 2).

### 1.2 The merge rule (for `ORC`)

Size every merge cycle at **40 minutes** (Friday: 25 to 45; rule L5). On Saturday morning **no cycle starts after 12:00** (the cycle then ends about 12:40, before the 13:00 cut and Khushi's recheck), and no merge deploys inside the K04 deck span (4.5 steps 3 to 5). For every MR, one at a time:

1. **One branch per item**, cut from the current `gitlab/next` in a fresh worktree `.worktrees/<name>-<n>` (never reuse a path, never stack one MR on another; rule L11). `npm ci`, then `npx prisma generate` (again after every rebase).
2. Rebase onto the current `next`. Check that the diff contains only the intended files (compare with the item's file list in this plan).
3. **Light local gate, then let CI be the full gate** (rule L9): `lint`, `npx tsc --noEmit`, the test written first, and the focused tests of the touched area. Run `npm run test:db` on a throwaway `docker run --rm` Postgres **only** when the database or routes are touched (CI does not run the DB-gated suites, `vitest.config.ts:30-37`). Run Linux pytest locally **only** when CI cannot cover it or CI is red; CI has the job `ppt-service-pytest` (`.gitlab-ci.yml:154`). Use the prebuilt Linux test image from P8; never rebuild it per MR.
4. Push. The MR pipeline must be **green on that exact head SHA**, and the MR base must equal the current `next` tip (`git merge-base gitlab/next <head>` equals `git rev-parse gitlab/next`). **Never push to `next` directly**; the only way in is a merged MR (rule L7).
5. Merge. Then wait for **all automatic jobs success, `deploy-next` success, and `https://staging.letsdoitsmartly.com/api/health` showing the merge commit**. The literal pipeline status stays "manual" because of the untouched `seed-modules-next` job (`.gitlab-ci.yml:410-424`); that is expected and is not a failure.
6. **Verdict before the next merge** (rule L1). On that deploy `ORC` runs the item's automated staging check (the oracle is named in the item's row) and writes one row in `LEDGER.md`: item, MR, merge SHA, deploy time (IST), check, verdict, evidence path. Verdicts are **PASS**, **FAIL** and **NOT-TESTABLE** (its own verdict, never a FAIL; rule L15). The next merge does not start until the row has a verdict. Khushi's check is the human half; it is not a merge gate, but a row is **released only when both halves are PASS**.
7. Never start the manual jobs `seed-modules-next` or `cleanup-next-disk`.
8. **After any revert** (rule L13): list the pipelines on `next`, cancel any pipeline for the pre-revert SHA, and confirm `/api/health` equals the revert SHA before writing "reverted" in the ledger.

**Red pipeline rule** (rule L4). Two different situations, because a failed **MR** pipeline has no merge to revert.

| Case | Action |
|---|---|
| **MR pipeline** (nothing merged yet): the failing test is on the **known-flaky list** (section 8.2) | Re-run that job **once**. Record both job URLs |
| **MR pipeline:** the failing test is in files the MR does **not** touch and is not on the list | Re-run that job **once**, add the test to the list with its job URL, open a flaky ticket for Track A |
| **MR pipeline:** the failing test is in files the MR touches, or the re-run fails again | **Do not merge.** A builder fixes it on the branch, or the item is parked. There is no revert because nothing was merged. Stop rule if it blocks the lane |
| **`next` pipeline after a merge:** a known-flaky test, or a test in files the merged MR does not touch | Re-run that job **once**, as above |
| **`next` pipeline after a merge:** a failing test in files the merged MR touches, or the re-run fails again | **Revert the merge on `next`** (revert MR, normal merge rule), then 1.2 step 8, **stop, write it up** (stop rule below). Do not re-run a second time |

**Stop rule** (rule L2). Every stop, red state or blocked action writes four things into `STATE.md` and into the chat: the **cause**; **who can unblock it** (owner, Khushi, `CL`); the **exact resume command or message**; and the **poll interval** (default 5 minutes). `ORC` keeps polling. If nobody answers in **15 minutes**, `ORC` pings the owner again with the same four things. Two status checks in a row that say "no change" are an escalation, not a repeat.

### 1.3 Steering, state and ledger

- `CL` writes steering messages as numbered blocks `S-01`, `S-02` and so on. The owner pastes them into the Codex chat.
- **Delivery check** (rules L2, L16). `ORC` answers every steering block in its next status line with `ACK S-nn <time IST> <one line: what it will do>` and appends the same line to `artifacts\ppt-saturday-20261010\STEERING.md`. If `CL` sees no ACK within **10 minutes**, `CL` tells the owner "S-nn not delivered" and the owner re-pastes it. A steering message without an ACK counts as not given.
- **`STATE.md`** (rewrite, never append): `next` and `main` tips, open MRs, the merge in progress and its stage, every worker (label, start time, last event time, process id), pending owner questions, last Khushi verdict, **last verified time**. Updated at every state change and at least every 15 minutes. `CL` and the status scouts read it; they do not ask `ORC` to repeat itself.
- **`LEDGER.md`** (the only record of verdicts): one row per item as in 1.2 step 6, plus Khushi's verdict and its evidence path when it arrives.
- **`SUMMARY.md`** is regenerated from `LEDGER.md` after every merge, never written by hand, and carries "last verified: HH:MM IST" (rule L16). The generator has a name and an owner: `artifacts\ppt-saturday-20261010\tools\make_summary.py`, written by the Sol harness worker with an offline test before G0-B (P14 (d)), run by `ORC`.
- **Times.** Every time is written with "IST" and taken from PowerShell `Get-Date`. Git-bash `date` and GitLab traces print UTC here (rule L19).
- **Off-plan work.** Anything not in this plan goes on a branch named `parked/<topic>` with no MR (rule L17). Friday's !390 (Add Member dialog) stays parked.

---

## 2. Lessons from Friday -> rule in this plan

Source: `friday-lessons.md` (19 lessons from the GitLab API, Agent Hub runs and the two Codex chats; 16 merges, 1 revert, 8 red pipelines, 115 worker runs). The rule numbers L1 to L19 match the lesson numbers and are used through the plan.

| # | What went wrong on Friday | Cost | Rule in this plan | Applied in |
|---|---|---|---|---|
| L1 | Merging ran ahead of verification and no ledger held PASS or FAIL. !381 merged 13:31 and passed staging 16:20; tasks 5, 6, 7, 13, 14 merged with no staging evidence; R1 shipped the member-order defect | Freeze and R2 depended on 7 checks, 0 run by 00:32 | **One ledger.** No merge starts until the previous row has a verdict on its own deploy. **R2 and R2.1 contain only rows marked PASS**, selected from a **commit-to-evidence manifest** (P14, 4.8) with typed rows and a named fallback SHA (Astra: the first draft had no complete evidence map) | 1.2 step 6, 1.3, 4.2 P14, 4.4, 4.8, 5.6 |
| L2 | A stop had no resume condition. The day chat stopped at 18:59; owner steering never reached it; status checks repeated "no change" for about 6 rounds | 3 h 17 min idle; three merges slid to 22:49 to 00:28 | Every stop states **cause, who unblocks, exact resume message, poll interval**. 15-minute re-ping. Two identical "no change" checks escalate. Every steering block needs an **ACK** line or it counts as not delivered | 1.2 stop rule, 1.3 |
| L3 | Pre-flight (logins, access, prod SELECTs) was never done. Cloudflare redirect, broken CA login, Showrunner `allowedPages` without leading slashes, Showrunner preset missing `/slide-rules`, no login saw the header download | R1 slid 13:30 to 15:58 (+2 h 28); checks ran 3 to 4 h after merges | **Gate G0 at 09:30, in two parts: no builder starts until P1 to P14 are green, the freeze is finished (4.2A) and D1 to D4 are answered; Khushi's part (G0-K) needs less.** P9 proves each login (login, landing page, one expected 403, page list). The freeze is not assumed: Friday's night files showed the F07 check failing and no candidate deck. !393 is rebased (a Sol builder resolves conflicts) and Astra-reviewed in the morning and is the second merge after R2 | 4.1, 4.2, 4.2A, 5.4 |
| L4 | Flaky tests were handled as defects. `test_transcode_async.py:170` failed `next` pipeline 2252 and !392 was reverted two minutes later; pipeline 2254 passed on the same SHA. Retry exemption covered only ThemeTab. Vouchers also failed in 2207 | F10 delayed 18:41 to 23:37 | **Retry once** when the failing test is outside the MR's files or on the flaky list; **revert** when inside. Fix all four flakes first in Track A (the cause, not a bigger timeout) | 1.2 red rule, 5.2 A-F1, 8.2 |
| L5 | The plan assumed human hours and CI speed it did not have. Freeze 19:00 and walkthrough 19:00 to 21:00 were planned; Khushi finished at 18:32; one merge cycle was 25 to 45 min | Freeze slipped more than 5 h 30 min; R2 Friday impossible | Size merges at **40 minutes**. Khushi **confirms her real hours by 09:30** (plan assumes 10:00 to 13:30 and a Monday check). **12:00 = last merge-cycle start (a 40-minute cycle plus Khushi's recheck must end before the cut). 13:00 = cut. 13:30 = push or not today.** Khushi starts at 10:00 on every day | 1.2, 4.1, 4.8, 7.3 |
| L6 | The acceptance harness (21 scripts, 43 offline tests, reviews) was built at night and run only after the last merge. Reviews found real bugs (a date-picker selector that does not exist, history page 50 vs 100). Scripts logged login emails | About 2 h of worker time with no staging check running | **Check each item on its own deploy** with the reviewed harness. At the freeze run regression and the full deck only. Copy the reviewed harness (read-only, hash manifest) into `artifacts\ppt-saturday-20261010\harness\` at P8; moving it into the repo is the scheduled Sunday item **A-HARNESS** (first Sunday merge, 10:00, `ORC` owner). Scripts never log emails or passwords | 1.2 step 6, 4.2 P8, 5.2 A-HARNESS, 10 |
| L7 | F02 went into `next` as a direct push by Khushi (14:30), two minutes after L08, with no MR or review. Two changes shared one deploy; the jitter bug was on staging 8 h 44 min | Defect on staging 14:30 to 23:14 | **No direct pushes to `next`.** Owner decision D6: protect `next` so that "Allowed to push" is No one and MRs are the only way in. Lane prompts say it too | 1.2 step 4, 4.3 D6, Appendix A |
| L8 | Production data steps are owner-only and were left pending. Deepak, `schedule.sql`; R1b never released | F02 and Deepak rolled into Saturday | **Owner SQL list with a time and a name** (4.12), now complete (`clubs-data.sql` and `saved-decks.sql` were missing from the first draft). The **F02 inverse is proved before the push** (4.9 PG-1), not after the release. **Deepak decided by 09:30**: surname or skip | 4.3 D2, 4.9, 4.12 |
| L9 | Windows local gates produced setup failures, not defects (ffmpeg path, Docker quoting, worktree HEAD not visible, CRLF, `NODE_OPTIONS`, EACCES, symlink EPERM), and ran serially before CI | 15 to 25 min per merge, 3 times at night | **Push after lint, tsc and focused tests. CI is the full gate.** Local DB and pytest only when CI does not cover the change or CI is red. Prebuilt Linux image, built once at P8 | 1.2 step 3, 4.2 P8 |
| L10 | Worker sandbox and the approval classifier blocked git (index lock, cherry-pick, status), the local app server, an SSH credential fetch | 4 blocks; L5 first push after 24 min; no UI screenshots | **Workers edit and test only. `ORC` does every git write.** On a block: ask once, wait, never retry an equivalent action. Merge button fallback is the owner's click (section 0). **Conflict contents are resolved by a Sol builder, never by `ORC`** (5.4). No local browser E2E: UI proof comes from Khushi and from DOM tests | 1.1, 5.4, 8.1 |
| L11 | MRs were stacked and commits copied (!384 had 7 commits and 75 files). Three conflicts and three rebases | 30 to 40 min | **One branch per item from the current `next`.** If a base is needed, merge the base first, then rebase. Never rewrite base commits. Track B uses a trunk and checkpoint branches (6.1) | 1.2 step 1, 6.1 |
| L12 | Builder timeouts and ghost workers. Two builds hit the 15.5 minute cap while writing receipts; three agy `protocol` failures; two Sol reviews showed "running" for 3 h 25 min | About 15 min per timeout; 3 h 25 min of false "running" | Builders do the **finish step last**: tests green, then the report within 10 minutes (the brief says so). **Kill any run with no event for 20 minutes** (whole tree) and record it. No agy anywhere. `ORC` sets an explicit run timeout on every call (**unverified**: the option name in `agentrun.py`; `ORC` reads `--help`) | 1.1, Appendix A |
| L13 | A duplicate pipeline deployed the reverted code. Pipeline 2254 (SHA `4372d0eb`) was created 13 s before the revert and deployed F10 at 19:07; `SUMMARY.md` said "never deployed" | Staging served reverted code about 6 min; summary wrong | **After any revert:** list the `next` pipelines, cancel any for the pre-revert SHA, confirm `/api/health` equals the revert SHA | 1.2 step 8, 4.8 |
| L14 | Stale docs sent Codex to production: `docs/runbooks/test-member-form-pipeline.md:4` and `docs/runbooks/bni-staging-hourly-backup.md:3` still call `bni.letsdoitsmartly.com` staging; the memory index says the same | One read-only call to production; risk of a write | **Every worker brief names the one staging host** (`staging.letsdoitsmartly.com`) **and lists the forbidden hosts** (`bni.` and `kronos.letsdoitsmartly.com`). Track A item A-DOC fixes the two runbooks. `CL` fixes the memory line | Appendix A, 5.2 A-DOC |
| L15 | Acceptance checks were specified wrongly (a countdown on a disabled schedule; a miscounted list; a slide misread). "Not testable" was recorded as NOT TESTED after an owner ruling | 15 to 25 min each plus false alarms | **Every check row names its oracle** (expected list, count, file or measurement) taken from the spec **and checked against the other rows for contradictions** (Astra found K04, Welcome Visitors, production slide count and F07 oracles that rejected correct output or accepted incomplete output; fixed in 4.4, 4.5, 4.10). **NOT-TESTABLE is a verdict of its own**, never a FAIL | 4.4, 4.5, 4.10, 5.3, 6.2 |
| L16 | `SUMMARY.md` went stale (last written 18:58, unrewritten at 00:30). Status checks repeated themselves | The owner had to ask | `SUMMARY.md` is **generated from `LEDGER.md` after every merge** with "last verified" time, by the named generator `tools\make_summary.py` (P14 (d)) | 1.3, 4.2 P14 |
| L17 | Off-plan and thin-MR work. !390 took 2 pipelines and about 1.5 h; some MR descriptions were 168 characters | CI capacity; lane focus | **Park off-plan work** on `parked/<topic>`. **MR template:** what changed, test output, what to click, expected result | 1.3, Appendix A |
| L18 | A legacy test file with embedded credentials was read at about 14:33 | Rotation owed | **Never open credential-like files.** Search with `grep -l`; if a hit looks like a secret, stop and report only the path. Secrets only from `.secrets` by name, only `ORC` reads that file. Owner rotates the exposed credentials (D8) | Appendix A, 9 |
| L19 | Mixed time zones: GitLab traces in UTC, git-bash `date` printing UTC, chat in IST | Confused sequences | Times only from PowerShell `Get-Date`; always written "IST" | 1.3 |

**The five rules that matter most today:** (1) verify each merge on its own deploy and release only PASS rows; (2) every stop says who unblocks it and when `ORC` polls again; (3) finish pre-flight before any worker starts; (4) plan from real capacity: 40 minutes per merge, the tester's real hours (10:00 on every day), 12:00 last merge-cycle start, 13:00 cut, 13:30 push or not today, nothing reverted on the critical path; (5) CI is the full gate, workers never touch git, and after a revert cancel the old pipelines.

---

## 3. Starting state (what is true now, what is unknown)

| Fact | Value | Source |
|---|---|---|
| Production `main` | `35d44b3b` = R1: G50, I02 + W5-A, CI-PYTEST, N09 | `git ls-remote` at 00:35 IST |
| `next` | `753b5e4f` = merge of !389 (photo fix). 37 commits ahead of `main` | `git log gitlab/main..gitlab/next` |
| On `next` and staging | N01 skip with warnings on four surfaces (`src/components/ppt/DeckWarnings.tsx` exists), L08, J06 under-photo fields with the narrow Showrunner permission, K04 linked copies (schema `20261009170000_slide_copy_of`, script `scripts/ppt/convert-clones-to-linked.ts`), F07 sponsor import, N04 last-minute stats (`edit-link.ts`, `useConfirmDiscard.ts`), I02 member order (!394), F02 ramp (migration `20261009150000_meeting_day_scheduling_for_all`) and its jitter fix (!396), F10 Green Smiley (!397), photo fix (!389) | `git log`, `git ls-tree` |
| **Not** on `next` | **N02** (`src/hooks/usePptGenerationJob.ts:262` `startDownload` and `:435-440` auto-download are still there); K04 Delete-all and Undo (no `delete-all` or `restore` route); M09; the stat icon picker (`StatListField.tsx` has no icon select); T13; T14; P3-00; J01 | `git show gitlab/next:<path>` |
| Freeze result | Seven staging checks, `R2-candidate-<F7>.pptx`, new `SUMMARY.md`. **Not done at 01:05**: the F07 check had failed at `753b5e4f` and a fix was only started (see the header and 4.2A) | **A completed freeze, as defined in 4.2A.** `F` may be a later SHA than `753b5e4f` |
| Staging | `https://staging.letsdoitsmartly.com`. Fetches, email and WhatsApp are off. Fetch schedule stays **disabled** | `2026-10-09-khushi-start-here.md` section 2; FRESH-CHAT-BRIEF |
| Production | `https://bni.letsdoitsmartly.com` (`kronos.letsdoitsmartly.com` redirects). Deploys on a `main` push with automatic rollback | same |
| K04 dry run on staging (Friday) | 9 identical copies, 6 differing, 1 report-only (Leadership Team). Differing: President 5, 8, 11, 12 (switched off, no own layout); Gold Sponsor 2 and Welcome Visitors 2 (no own layout). **It ran over two REST snapshots, not the CLI, so it is not apply-compatible.** No apply was run | `artifacts\ppt-friday-20261009\k04-staging-mr-evidence.md` |
| Deepak | Production member id `85d1472e...` (full id from the owner), INACTIVE, no last name, `waitingForBni` false | owner brief |
| Test logins | Chapter Admin, Showrunner and LT (header-download access) in `C:\Users\Administrator\.secrets\staging-test.env`. Only `ORC` reads that file. This PC passes Cloudflare by office-IP bypass. Staging only, `Test ` data only, removed afterwards (application Delete is a soft delete; see section 8.3) | owner brief; FRESH-PROGRESS line 42 |
| Slide count baseline | 256 slides, Kronos LT20, meeting 14 Oct | `FRESH-PROGRESS.md` (baseline inspection) |
| Dates | Tue 13 Oct 20:00 deploy freeze until the 21:30 lock completes. Wed 14 Oct meeting. Hotfix R2.1 preferred by Tue 12:00 | owner brief |

**What "R2" contains.** Everything on `next` from `main..S` where `S` is the SHA chosen by the rule in 4.8 (`main..753b5e4f` is 37 commits on 13 first-parent entries; the list is joined to `R2-MANIFEST.md`), plus N02 or a FIX only if its own row is PASS. R2 carries three new migrations: `meeting_day_scheduling_for_all` (rewrites every `BniFetchSchedule` row: `useMeetingDayScheduling = true`, `nextScheduledAt = NULL`, and the column default), `slide_copy_of` (additive columns) and `role_fields_under_photo` (additive column). (`member_waiting_for_bni` is already in `main`, checked.)

---

## 4. Morning release track (10:00 to 14:00), R2 by 14:00

> **Revised after Astra's review (section 11).** The big changes against the first draft: K04 is applied **after** the walkthrough's data edits and rehearsed before any behavioural edit (4.5); the last merge cycle starts at **12:00**, not 12:45, and nothing is reverted on the critical path (4.8); recovery needs a **proved inverse before the push** and a revert that goes through `next` (4.9); the freeze is not assumed (4.2A); release selection uses a commit-to-evidence manifest (P14, 4.8); Khushi starts at 10:00 on every day and is the only tester (4.4, 4.10); Wednesday gets its own timed receipts (4.13).

### 4.1 Timetable

| Time (IST) | Who | What | Output |
|---|---|---|---|
| 07:30 | Owner | Stops any Friday-night chat still running (after its current worker ends). Starts the fresh Codex chat and tells it to read `artifacts\ppt-saturday-20261010\SATURDAY-CHAT-BRIEF.md` | Chat running |
| 07:30 to 09:30 | `ORC`, `CR`, one Sol harness worker | Pre-flight P1 to P14 (4.2) **and freeze recovery** (4.2A) unless `SUMMARY.md` already holds a completed freeze | `PREFLIGHT.md`, new `SUMMARY.md`, `R2-MANIFEST.md`, candidate deck |
| 08:30 | `CL` | Reads `PREFLIGHT.md`, `SUMMARY.md`, `R2-MANIFEST.md`. Says GO or NO-GO on candidate `F` and on the manifest | Steering S-01 |
| 08:30 to 09:30 | Owner, Khushi | Owner answers D1 to D4, D6, D9, D10, D11, D13, D14 (4.3, section 9). Khushi confirms her hours today, a Saturday production window and Monday from 10:00 | Answers in the chat |
| **09:30** | `ORC`, `CL` | **Gate G0 in two parts** (4.2). **G0-K** (Khushi can start at 10:00): P1 to P3, P9 to P11, the W8 and W9 fixtures, D9, D11. **G0-B** (builders): P1 to P14 green, freeze recovery finished, D1 to D4 answered. If G0-B is red only the harness repair worker runs; the stop rule (1.2) applies | `G0-K` and `G0-B` lines in `STATE.md` |
| 09:30 | `ORC` | If G0-B is green: starts SB-1 (N02, 4.6), SB-2 (A-F1, test files only, held until after R2) and `CR-1`. Starts the !393 rebase (5.4). **N02 does not start after 10:30**; later it is Track A | Workers running |
| 09:45 | `ORC` | **K04 preview report** (read-only, CLI, P6). It only settles D1 and shows that the Friday counts still hold. It is **not** the report that apply consumes (4.5) | `copy-report-preview-*.md` |
| 10:00 | Khushi | Pass 1, in this order: **W1, W5, W2** (they change Kronos data; finish and remove the Test data by about 11:05), then W3, W4, W6, W7, W8, W9, W12 | Rows in the channel |
| 10:00 to 11:05 | `ORC` | No Kronos slide-data edits by `ORC`. Prepares the photo-count map, the expected lists (F07, F10), the F02 inverse harness on synthetic rows (4.9) | |
| 10:30 | Owner | Reads the preview report. D1 confirmed | |
| about 11:05 (after Khushi writes "W1, W2, W5 done, Test data removed"; latest 11:30, else the K04 steps move to Sunday) | `ORC` | **K04 window** (4.5): fresh report, pre-apply deck, apply, post-apply deck and comparison, rollback, hash check, re-apply. No staging merge deploys inside the deck span | Receipts |
| **12:00** | `ORC` | **Last merge-cycle start for R2** (N02 or a FIX). No cycle starts later. The cycle ends about 12:40 with its verdict; Khushi rechecks until 12:55 | |
| 12:00 to 12:30 | Khushi | W11 (after the K04 rollback rehearsal is done), then W10 | |
| 13:00 | `CL` + owner | **R2 cut-off** (4.8) | R2 SHA, or the late rule |
| 13:00 to 13:15 | `ORC` + `CR` Astra | R2 pack and read-only review of `main..R2` | `R2-PACK.md`, review |
| 13:05 | Owner | Runs the **before** files: `schedule.sql`, `active-members.sql`, `jobs-history.sql`, `catalog-prod.sql` (4.12) | Files in `prod\` |
| 13:05 to 13:25 | `ORC` | Derives `f02-inverse.sql` from the before snapshot and proves it on a disposable Postgres (4.9, gate PG-1) | `f02-inverse-proof-*.txt` |
| 13:25 | `CL` + owner | GO or NO-GO. Needs: pack complete, review clean, PG-1 PASS, registry images present | |
| 13:25 to 13:30 | Owner | Pushes R2 (4.9) | `main` = R2 SHA |
| 13:30 to 14:00 | Owner + `ORC` | Production deploy, health, post-release checks (4.10). `next` stays frozen until the production `deploy` job has succeeded **and** PC-1 has passed | |
| about 14:00 | | **R2 live (target).** `next` unfreezes at that point and not earlier | |

### 4.2 Pre-flight (P1 to P14), `ORC`, from 07:30

| # | Check | Pass when |
|---|---|---|
| P1 | `git fetch gitlab main next`. Record both SHAs | `main` = `35d44b3b`; `next` = `F` as named by a completed freeze (4.2A). **`F` is not assumed to be `753b5e4f`** |
| P2 | Staging health `https://staging.letsdoitsmartly.com/api/health` | status ok, db connected, version = `F` short SHA |
| P3 | The `next` pipeline of `F` | All automatic jobs success, `deploy-next` success. Status "manual" is expected |
| P4 | **Freeze state.** Run 4.2A. **Friday lesson L1:** at 00:15 only 4 of 14 tasks had a staging verdict | Freeze complete as defined in 4.2A. Deployment evidence alone is **never** a PASS |
| P5 | Agent Hub: no entry shows "running" without a live process. Kill any child tree, mark entries stopped (Friday: two ghost entries for 3 h 25 min) | Zero stale entries |
| P6 | **DB route for the K04 tool.** The tool needs an explicit `DATABASE_URL` and never reads `.env` (`scripts/ppt/convert-clones-to-linked.ts:1,27`). `ORC` states how it will reach the **staging** database (**unverified: no route is documented**), without writing the URL anywhere. Owner approves | Route approved, or the K04 staging conversion moves to Track A |
| P7 | Disk on the CI runner and the staging VM (the deploy refuses above 80 percent) | Below 70 percent |
| P8 | Local tools (rule L9): Docker running; the Linux pytest image `ppt-friday-pytest:*` **built once** and tagged (or rebuilt once now, not per MR); `npm ci` works in a fresh worktree. Env var trap: Windows drops empty environment variables, so git network calls use a command-scoped credential helper and one header slot (FRESH-PROGRESS line 17). Copy the reviewed acceptance harness (from `.worktrees\night-freeze-verify\.scratch\fresh-night`, **unverified path**; Friday's progress file names `.scratch/fresh-night`) read-only into `artifacts\ppt-saturday-20261010\harness\` with a SHA-256 manifest (rule L6) | A throwaway `git fetch` and `npm ci` succeed; image present; manifest written |
| P9 | **Logins proven** (rule L3). For each of Chapter Admin, Showrunner and LT: sign in; the landing page loads; one request that must give 403 gives 403; Showrunner reaches `/slide-manager`, `/showrunner`, `/slide-rules`, `/assignments`; LT sees the header "Download PPT" button. Cloudflare path confirmed from this PC (office-IP bypass, no headers). Nothing printed or logged | CA, SR, LT all pass every line, or the missing grant is written down and the owner fixes it before 09:30 (Friday: Showrunner `allowedPages` without leading slashes and a missing `/slide-rules` preset cost 1 h 47 min). Friday's login smoke passed at `753b5e4f`; it is repeated on `F` |
| P10 | Create the evidence folder `artifacts\ppt-saturday-20261010\` with `STATE.md`, `LEDGER.md`, `STEERING.md`, `CHECKLIST.md`, `PREFLIGHT.md`, `R2-MANIFEST.md`, `checks\`, `evidence\`, `prod\`, `harness\`, `tools\`. Owner names the **one channel** where Khushi writes verdicts (4.4) | Folder exists; channel named |
| P11 | **Hosts** (rule L14). Staging is `https://staging.letsdoitsmartly.com` only. `bni.letsdoitsmartly.com` and `kronos.letsdoitsmartly.com` are **production**: no request at all. Old session files `refresh-ordinary-sa-session*.cjs` and `ordinary-sa-storage.json` point to production and are not used. `docs/runbooks/test-member-form-pipeline.md:4` and `docs/runbooks/bni-staging-hourly-backup.md:3` are wrong; do not follow them | Written into every worker brief |
| P12 | **`next` is protected against direct pushes** (rule L7, D6). `ORC` reads the branch rule through the API (**unverified**) | Push is "No one" and merge is allowed, or the owner has refused D6 and the lane prompts carry the ban |
| P13 | **Owner SQL files exist and parse.** `schedule.sql` (the owner has it). `ORC` drafts, the owner reviews, **no agent runs production SQL**: `active-members.sql` (read-only: active members **with ids and names** per chapter, not only counts), `jobs-history.sql` (read-only: `BniFetchJob` rows created after a given time with `status`, `triggerType`, `startedAt`, `completedAt`, `lastError`, joined to `BniFetchHistory` `success`, `importBatchId`, `completedAt`), `catalog-prod.sql` (read-only: the enabled `SlideDefinition` rows of Kronos by key and order), `clubs-data.sql` (L09), `saved-decks.sql` (K01), and `deepak-check.sql` plus `deepak-update.sql` (if D2 = surname). `ORC` takes table and column names from `prisma/schema.prisma` at `gitlab/next` (`BniFetchJob`, `BniFetchHistory`, `BniFetchSchedule` exist there). `f02-inverse.sql` is **not** drafted here: it is derived from the before snapshot (4.9) | The files exist in `prod\` |
| P14 | **Release-selection evidence** (new). (a) `R2-MANIFEST.md`: one row for every first-parent entry in `git log --first-parent gitlab/main..F` (13 entries covering 37 commits at `753b5e4f`, each row listing its commits): MR, short SHA, task id, user-visible yes or no, in the **mandatory set M** (4.8) yes or no, acceptance row (W-n, check id or "no user-visible effect"), evidence path, state (`PASS`, `FAIL`, `NOT-TESTABLE`, `DEFERRED`, `BLOCKED`). A commit without a row blocks the pack. (b) The **fallback SHA** `FB`, chosen and written into `STATE.md` **before any post-`F` merge** (normally `F` itself once its must-have rows are PASS). (c) Registry proof: the images `app`, `ppt-service` and `worker` tagged with the short SHA exist for `F` and `FB` (read-only, as the CI `build` job inspects them, `.gitlab-ci.yml:194-225`; **unverified** that this PC can read the registry; if not, the owner or `CL` reads it through the GitLab UI). The registry keeps the 10 newest `$CI_COMMIT_SHORT_SHA` images per service and removes older ones after 14 days (`docs/DEPLOYMENT.md:224-226`); `F` and `FB` are only days old, but `ORC` proves it instead of assuming it. (d) `tools\make_summary.py`: the named generator that builds `SUMMARY.md` from the `LEDGER.md` table with a last-verified time; written by the Sol harness worker with an offline test, run by `ORC` after every merge (rule L16) | Manifest complete and reviewed by `CL` at 08:30; `FB` recorded; images present; generator test green |

**Gate G0.** Two parts, because Khushi's start does not need the builders' prerequisites. **G0-K** passes when P1 to P3, P9 to P11, the W8 Test-member and W9 fixtures, D9 and D11 are in. **G0-B** passes when P1 to P14 are green, 4.2A is finished and D1 to D4 are answered. Until G0-B passes **only the harness repair worker** (edit-only inside `harness\` and `tools\`, never the repo) may run. If G0-B is not green at **10:30**, N02 is dropped to Track A; A-F1 may still start (test files only, off the R2 path).

### 4.2A Freeze recovery (inside 07:30 to 09:30; replaces "per SUMMARY.md at freeze")

**What the Friday-night files said at their last read (01:05 IST).** `SUMMARY.md` is still the 18:58 record. `FRESH-PROGRESS.md` shows !396, !397 and !389 merged and deployed (staging `753b5e4f`), login smoke passing for CA, SR and LT, and the F02 final gate passing at `753b5e4f` (129 ramp tests and 13 disposable-database cases; the final "after" schedule read was still pending). But **check 1 (F07 sponsor import) FAILED at `753b5e4f`**: the preview returned HTTP 500 (`DOMMatrix is not defined` while the pdf-parser module loads). A fix on branch `night/f07-runtime-1` was started and the note says any new fix needs fresh gates, CI, deploy and a rerun of the F02 gate. The N04 check had first failed on a harness readiness fault, for which a Sol fix was recorded. No `R2-candidate-*.pptx` exists in `night-freeze`. **So `F` may be a later SHA than `753b5e4f`, and almost none of the seven checks has a completed receipt.**

**The freeze is complete only when all of these hold.**

1. `F` is a `next` SHA and its pipeline, `deploy-next` and the staging health agree.
2. The seven checks of `FRESH-CHAT-BRIEF.md` section B (F07 import, member order, N04, F10, photo box, F02 at `F`, regression) each have a `PASS`, `FAIL` or `NOT-TESTABLE` row in `LEDGER.md` with an evidence path, **made on `F`**. Evidence from another SHA is void. A deployed commit with no check is not a PASS.
3. `R2-candidate-<F7>.pptx` exists and its SHA-256 is in `LEDGER.md`.
4. `SUMMARY.md` was regenerated from the ledger (`tools\make_summary.py`) with a last-verified time.
5. If any code merged after `753b5e4f`, the F02 final gate was re-run on `F` (disposable database, no staging schedule change).

**Path A: a completed freeze already exists** (the night chat finished). `ORC` re-checks P1 to P3, opens two evidence files at random, regenerates `SUMMARY.md`, and goes on.

**Path B: it does not.** `ORC` finishes it, in this order:

| Step | Work | Who |
|---|---|---|
| R1 | Read `FRESH-PROGRESS.md` to the end; list open branches (`night/f07-runtime-1` and others), open MRs and unfinished worker output; clean the Hub (P5) | `ORC` |
| R2 | If the F07 runtime fix is not merged: finish it as merge cycle **FIX-0** under 1.2 (a Sol builder edits, `ORC` does git; about 40 minutes). It is the first morning merge. Every later check runs on the resulting SHA | `ORC`, Sol |
| R3 | **Harness repair** (permitted before G0-B): a Sol worker edits only the copy in `harness\`, verifies the selector and readiness fixes recorded at about 00:50, repairs what is still broken, and writes `tools\make_summary.py` | Sol (SB-3) |
| R4 | Run the seven checks on `F`. Split the work: `ORC` runs the staging-facing checks (F07 import, member order fixture, N04 with the SR login, F10 fixture) and generates the candidate deck; `CR` read workers analyse the deck offline (photo box, regression, slide count). **Priority** for the automated halves of the walkthrough rows: the five must-haves, then F07, F10, order, N01 | `ORC`, `CR` |
| R5 | Write `SUMMARY.md` | `ORC` |

**Time check.** Seven checks at 10 to 15 minutes each are 70 to 105 minutes, plus the pre-flight, plus FIX-0 (40 minutes) and the deck (10 minutes). On path B with FIX-0 this does **not** fit into 07:30 to 09:30. So the rule is: whatever is not done at 09:30 does not stop Khushi (G0-K) and does not stop A-F1, but N02 is held (G0-B), and a walkthrough row whose automated half is missing is **not PASS** (4.8 treats it as unchecked). `ORC` tells the owner at 08:30 which path it is on and how late G0-B will be.

### 4.3 Owner decisions before 10:00

| # | Decision | Default if no answer | Effect |
|---|---|---|---|
| D1 | **K04: convert all 15 copies or only the 9 identical ones?** | **9** | 9: no code change; the six differing copies stay **independent copies** (Assignments still shows them as separate slides). 15: a new option in the conversion tool so that "switched off" is not a difference and a copy with no layout of its own takes the original's layout. That is an M-size build with Astra review, and the tool must be merged by an MR before it is used, so **with D1 = 15 the whole K04 staging and production conversion moves to Sunday** (item A-K04-15, first in Track A after A-F1; W11 is `DEFERRED`). It also changes how two enabled slides look (Gold Sponsor 2 and Welcome Visitors 2), so those two changes go into an explicit expected-change list that Khushi approves (4.5). (Code check: `scripts/ppt/clone-conversion-core.mjs:171` lists `isEnabled` and `:177` the effective layout as differences. My reading that the switch-off is harmless and the layout adoption is the only visible change comes from the Friday report and is **unverified**; Astra reviews the option before any apply) |
| D2 | **Deepak:** supply the exact BNI surname, or skip | Skip | Surname: `ORC` drafts a one-row update file (pre-SELECT, UPDATE, post-SELECT); the **owner** runs it with `run.bat` **before the R2 push**. Skip: he stays inactive and off the deck |
| D3 | **N02 go or no-go** | Go | Go: SB-1 builds it (4.6) once G0-B passes |
| D4 | **Merge authority for Saturday:** `ORC` merges lane MRs into `next` one at a time under section 1.2 (as authorised Friday night) | Yes | Starting the chat from the brief repeats the authority |

Also asked before 09:30 (answers feed G0): **D6** protect `next` against direct pushes (rule L7); **D9** the verdict channel; **D10** the DB route for the K04 tool; **D11** Khushi's hours (including a Saturday production window and Monday from 10:00); **D13** the Tuesday and Wednesday tester windows and the response if the Tuesday lock fails; **D14** the late rule (4.8). D5, D7, D8 and D12 come later (section 9).

### 4.4 Khushi's PowerPoint walkthrough (checklist)

**How she gets the deck.** After `ORC` confirms staging health shows `F`, she generates the deck herself on staging (Chapter Admin, theme LT20, meeting Wed 14 Oct) and opens it in **real PowerPoint**. The control copy for the automated checks is `R2-candidate-<F7>.pptx`. Slide numbers differ between decks, so `ORC` gives her a **photo-count map** (slide number, slide key, photo count) produced from the candidate deck with python-pptx.

**Recording (one channel only).** Friday's GitLab tracking issue was dropped at 12:45 and nothing replaced it; no human comment exists on any of the 17 MRs (lesson L1). So the owner names **one** place at 09:30. Default: a GitLab issue "PPT Saturday checks (10 Oct)" with the 13 rows below, because it is the only channel `ORC` can read through the API. For each row she writes one line: **PASS, FAIL or NOT-TESTABLE**, what she saw, a screenshot name. `ORC` reads the channel every 15 minutes and copies each verdict, with her words and the time, into `LEDGER.md`. If the owner picks another channel, the owner pastes her verdicts to `ORC`.

**Row types and states (new).** A universal "three parts" rule does not fit every row, so:

| Type | Rows | PASS needs | Gates the R2 SHA? |
|---|---|---|---|
| Code row | W1 to W9 | three things: the lane's automated evidence (`ORC`, oracle named in `R2-MANIFEST.md`), her staging check, her PowerPoint check | Yes, when the item is in the SHA |
| Data row | W11 | her check of a staging data operation plus `ORC`'s pre and post comparison | **No.** The code is already in `F`. A FAIL stops the production conversion, not R2 |
| Observation row | W10, W12 | her note. W10: a defect found belongs to a code row, which becomes FAIL. W12: yes or no per stat row, an input to D5 | No |
| Conditional row | W13 | as a code row, **only if N02 is in the SHA** | Only if N02 is in |

Row states: `PASS`, `FAIL`, `NOT-TESTABLE` (a verdict of its own, never a FAIL; rule L15), `DEFERRED` (the item is not in the SHA by design, so the row is absent and is not a failure) and `BLOCKED` (waiting for an owner answer). Nothing passes on a past claim.

| Row | Item | Her steps (staging and PowerPoint) | Expected (the oracle) | Min |
|---|---|---|---|---|
| W1 | **Must-have 1: K04 linked copies** (changes Kronos data; first block) | Slide Manager: "Use this slide again" on President Announcement. Change the original's title to a Test marker, Generate. Try to edit the copy. Try to delete the original. Remove the Test copy, restore the title | Original and copy both show the marker; copy shows "Follows ..." and "Edit original"; copy edit is refused (409 `COPY_FOLLOWS_ORIGINAL`); original delete is refused (409 `HAS_COPIES`) | 20 |
| W2 | **Must-have 2: J06 fields under photo** (changes Kronos data; first block) | As Showrunner: President = Name + Role; a group role = Name + Category + Company. Generate. In PowerPoint look at counts 1, 2, 3, 4, 5, 8 using the count map. Restore the earlier field choices | Each field on its own line, at most 3 lines, photos in the same place as before, long names in full | 25 |
| W3 | **Must-have 3: L08 even champions** | Champions of the Month pages in the deck | No page with a single member while another page of the same category is full; pages in a category differ by at most 1 (9 gives 5 + 4). No "Page" label, month label present | 10 |
| W4 | **Must-have 4: photo size** | Slide "Ahmedabad Stats" (slide 38 in the old deck, find it by key) and 5 neighbours | Photo box 3.25 x 3.979 in (`ORC` measures it too); nothing overlapping or clipped | 10 |
| W5 | **Must-have 5: N04 last-minute stats** (changes Kronos data; first block) | As Showrunner open `/kronos/slide-manager?edit=slide_28_global_stats`. Change a figure, close without saving (it asks), save ("Saved" time shows), Generate. Restore the original value. Time the whole cycle | The figure is on the stats slide; the guard asks; "Saved" shows | 20 |
| W6 | **F07 sponsor import** | Clubs and Recognition slides | Names per tier equal `evidence\f07-expected.md`, computed **independently of the deck** by a `CR` worker from the imported data (latest-month `lifetimeSponsorships` per member) and the tier thresholds read from the club block of `src/lib/ppt/generators/rules-based.ts`. A tier with no members emits no slide. "Members are listed on tiers that have members" is **not** enough | 5 |
| W7 | **F10 Green Smiley** | Green Smiley slide against the expected list in `evidence\f10-expected.md` (`ORC` computes it: active members green in each of the last 3 calendar months) | Same names | 5 |
| W8 | **Member order (!394)** | Weekly and R&T slides. A hand-added `Test` member that `ORC` creates **before the K04 fresh report** and removes **after K04 step 7** (it is part of the report's state) | Seated members first in seat order, then the `Test` member | 5 |
| W9 | **N01 warning** | `ORC` sets up the fixture on the second test chapter (a slide linked to a deleted layout document; `ppt-service/slide_templates.py:273` raises "selected linked layout document is missing" and the N01 skip catches it, `:102`). She downloads the deck from the Showrunner Generate panel and the header Download dialog | The deck arrives. Both places name the slide left out | 10 |
| W10 | **Skim of the whole deck** (observation) | Slideshow through the deck | No red card, no overlap, nothing under the footer. Slide count equals the count `ORC` predicts **from the same data and configuration snapshot** (catalog hash and import cutoff recorded with the deck), not a remembered number | 15 |
| W11 | **K04 converted slides** (data row; after the K04 rollback rehearsal, from 12:00) | The converted President, Title Sponsor, Gold Sponsor, Welcome Visitors slides. Edit an original, Generate, check that every converted copy follows. Try to edit a copy and to delete an original with copies | Converted copies: same content and positions as before conversion (`ORC`'s comparison); they follow the original; copy edit refused; original delete refused. Assignments: the converted copies show "Follows ..." and have **no mapping of their own**; the unconverted copies still show as separate slides with the mapping counts listed in the report (D1 = 9). No "No role linked" on a converted copy | 20 |
| W12 | **Stat icons present?** (observation, part of the W5 deck) | Slides 28 and 29 (keys `slide_28_global_stats`, `slide_29_india_stats`) | Write yes or no **per stat row**. "No" triggers decision D5 and Track A item A-ICON | 5 |
| W13 | **N02 one download** (conditional, after N02 deploys) | Showrunner presses Generate, nothing downloads by itself, one press of Download gives one file | One file. Same from the header "Download PPT" with the LT login | 10 |

Total 160 minutes of her time between 10:00 and 13:15 (195 minutes available, 35 slack). **Order:** W1, W5, W2 first (65 minutes, done by about 11:05 so that K04 can take its fresh report), then W3, W4, W6, W7, W8, W9, W12 (50 minutes, during the K04 window, from decks she already has), then W11, then W10 and W13; the slack is for rechecks. **Cut order if she runs short:** W10, then the PowerPoint half of W7 (the automated list stands in), then the header half of W9. W1 to W5 are never cut. A FAIL found after about 11:15 cannot be fixed in time for R2: 4.7 and 4.8 say what happens.

### 4.5 K04 conversion on staging (`ORC` runs it, Khushi checks)

Applies only after D1 = 9 is answered and P6/D10 is approved. The tool modes are `--report` (default), `--dry-run`, `--apply --report-file <file>` and `--rollback <file>` (`scripts/ppt/clone-conversion-core.mjs:30-51`). There is no `--force`.

**Guards that are deliberate and are never worked around** (`scripts/ppt/clone-conversion-store.ts`): apply refuses unless the chapter's whole state (slide definitions, mappings, roles, designations, layouts, sequences, members with profiles, theme) is **identical to the report** ("Report/application drift", `:109`); rollback refuses if an original, a role or a mapping changed after apply ("Newer row, root, role or mapping state changed after Apply", `:157`). Restoring a visible value does not restore `updatedAt`, and archived Test rows stay in the state. So **no Kronos edit may fall between the fresh report and the end of the rehearsal**, and **no behavioural edit may happen before the rehearsal**. A drift error means a new report, never a bypass.

| # | Step | Who | Check |
|---|---|---|---|
| 0 | **Preview (09:45).** `--report` through the CLI, chapter `kronos`, default groups (President, Title Sponsor, Gold Sponsor, Welcome Visitors; Leadership is report-only). Read-only | `ORC` | Counts: 9 identical, 6 differing, 1 report-only (Friday numbers). The owner reads it and confirms D1 (10:30) |
| 1 | **Window opens.** Khushi has written "W1, W2, W5 done, Test data removed". No `ORC` Kronos fixture or freeze check is still running (the report is always last). No staging merge is in its deploy span. The Test member for W8 exists | `ORC` | Written in `STATE.md` |
| 2 | **Fresh report and row snapshot.** `--report`, then `--dry-run`, through the CLI. Save `artifacts\day1\copy-report-kronos-<time>.json` and `.md`. Dump the touched rows and hash the dump | `ORC` | Counts equal the preview. **If they differ, stop** (stop rule): the owner reads the new report first |
| 3 | **Pre-apply deck.** Generate the Kronos deck on staging with the CA login. Save `evidence\k04-pre-apply.pptx`; extract slide text, shape boxes and photo boxes. Record the data and configuration snapshot (catalog hash from the report, import cutoff) | `ORC` | Slide count recorded |
| 4 | `--apply --report-file <the fresh report>`. The tool first writes `backups\clone-conversion-kronos-<time>.json` | `ORC` | Backup file exists. Converted count equals the report's identical count (9). A second apply changes nothing |
| 5 | **Post-apply deck.** Generate again and compare with step 3 | `ORC` | Same slide count. Converted copies have **zero** differences in text and boxes (Welcome Visitors: physical slides = logical slides x `max(1, ceil(N / 6))`, N = visitors; an empty list still emits one slide, `ppt-service/templates_misc.py:209-213`, `VISITORS_PER_SLIDE = 6` at `:85`). The six unconverted copies are unchanged. (With D1 = 15, which runs on Sunday, the expected differences are exactly Gold Sponsor 2 and Welcome Visitors 2, listed in advance and approved by Khushi; everything else is zero) |
| 6 | **Undo rehearsal, before any behavioural edit.** `--rollback <backup file>`; dump the touched rows again | `ORC` | Hash equals step 2's hash |
| 7 | **Re-apply** from the same report | `ORC` | Row dump hash equals step 4's. A second backup file exists. Then `ORC` removes the W8 Test member |
| 8 | **Behaviour** (W11) | Khushi | From 12:00. After the first edit of an original, rollback is refused by design: the staging conversion is final |
| 9 | Production (4.10 PC-5) | Owner | Only after steps 0 to 8 pass **and** a recorded Khushi production window (D11) |

The window is about 55 minutes (about 11:05 to 12:00). If P6 has no approved route by 10:30, or the window cannot open by 11:30, steps 1 to 8 move to Track A (Sunday) and the production conversion waits for them. R2 does not depend on the conversion: the code is on `next` already and the conversion is a separate data step.

### 4.6 N02 build (SB-1), if feasible

| Item | Detail |
|---|---|
| Goal | Exactly one download. Generate never downloads by itself |
| Spec | `2026-10-09-ppt-gap-specs.md` section 4, "Task N02-MIN"; `2026-10-09-ppt-task-triage.md` C.5 |
| Code facts (re-read at `753b5e4f`) | `src/hooks/usePptGenerationJob.ts:262` (`startDownload`) and `:435-440` (`finishTerminal` downloads when `autoDownload`) are the auto-download defect. In `GenerateDeckPanel.tsx` the done-state "Download ZIP" link has `onClick={handleOpenDownloadModal}` (`:308`), which calls `preventDefault` (`:130-132`) and opens a **second** dialog with another "Download PPT (ZIP)" link (`:438-449`), so the native download never happens from the first link. `PptDownloadHeaderButton.tsx` **already stays open** after generation and renders its own "Download ZIP" link when the job is done (`:267-271`); it needs no new link and is edited only if its test shows a need. `MeetingBuildPanel.tsx` and `ppt-builder/page.tsx` already work. (Astra's review corrected my first draft here) |
| Owned files | `src/hooks/usePptGenerationJob.ts`, `src/components/ppt/GenerateDeckPanel.tsx`, their test files (`usePptGenerationJob.test.ts`, `GenerateDeckPanel.test.tsx`), and `PptDownloadHeaderButton.tsx` plus `__tests__/PptDownloadHeaderButton.test.tsx` only if needed. No other lane touches these in the morning |
| Tests first | The two hook tests that expect a direct download become "does not download by itself" and fail first; the panel test expects exactly one element named "Download", an `<a>` with the job `href` and `download`, no dialog on click, no "Download PPT (ZIP)" button; the header test expects one download link in the open dialog and `DeckWarnings` still shown (a guard that should already pass) |
| Gate | Section 1.2 step 3 (no schema, no `test:db`; `npm run build` yes) |
| Start / ready / merge | Start at G0-B, **not after 10:30**. MR ready target 11:45. Its merge cycle starts no later than **12:00** and never inside the K04 deck span (4.5 steps 3 to 5). FIX merges have priority over N02. Otherwise N02 is Track A |
| Automated acceptance | `ORC` with the SR login: press Generate, record the Network log: no request to `/api/ppt/jobs/<id>/download` until Download is pressed, then exactly one. Same from the header button with the LT login |
| Khushi | W13 |
| Review | Sol read review (`CR`), not Astra (low risk) |

### 4.7 Fix loop for FAILs

| Step | Rule |
|---|---|
| 1 | Khushi marks FAIL with a note. `ORC` opens a ticket `F-nn` in the issue within 5 minutes: row, what failed, expected, evidence |
| 2 | `CL` classifies: **R2-blocker** (a must-have W1 to W5, or F07/F10/order/N01 wrong, or anything that would hurt the Wednesday deck) or **R2.1** (cosmetic or later) |
| 3 | R2-blocker: SB-3 (the reserve builder) fixes it, tests first, **45-minute budget**. The MR must be ready by **11:50** so that its merge cycle starts by 12:00. A FAIL found after about 11:15 cannot reach R2: it follows 4.8 ("a member of M is FAIL") |
| 4 | Same merge rule (1.2). Then Khushi re-checks the row (10 minutes) |
| 5 | A second FAIL on the same row stops that row: it is not fixed a third time. Because it is a post-`F` change the fallback `FB` applies, and the revert is a Track A item after R2 (4.8) |

### 4.8 R2 cut-off and go/no-go (13:00)

**The mandatory set M** (marked in `R2-MANIFEST.md`): W1 to W5, F02 (migration and worker; deadline Tue 13 Oct 20:00), N01 skip warnings, F07, F10 and the member-order fix. Everything in `main..F` is a pre-frozen history. **N02 and every FIX are post-`F`, optional changes.**

**Rule.** R2 is the newest `next` SHA `S` such that all of these hold:

1. `main` is an ancestor of `S` and `S` is on the first-parent line of `next` (so the push is a fast-forward).
2. The manifest has a state for **every** commit in `main..S`. Every row of M is `PASS`. Every other in-scope row is `PASS`, `NOT-TESTABLE` with the owner's written acceptance in the ledger, or "no user-visible effect" (reviewed). No `FAIL`, `BLOCKED` or unchecked row is in `S`. A `DEFERRED` row is simply absent from `S` and is not required.
3. `S` has a green pipeline, a green `deploy-next` and its **own ledger verdict, written at its own deploy** (staging health showed `S` at that time; at release time staging may show a newer SHA).
4. The three images tagged with the short `S` exist in the registry (production **promotes** them and refuses to build, `.gitlab-ci.yml:194-205`).

**No revert on the critical path.** A post-`F` merge that FAILs is **not** reverted before R2. R2 stops at the last all-PASS SHA before it (the recorded fallback `FB`, normally `F`). Its revert is Track A **item 0** after R2. Because M lives entirely in `F`, falling back never drops a member of M. This replaces the first draft's "revert at 13:00, then 13:35".

| Situation at 13:00 | Action |
|---|---|
| Every in-scope row PASS up to the `next` tip | R2 = the tip |
| A post-`F` merge (N02 or a FIX) is FAIL, or its row is unchecked | R2 = the SHA before it (`FB` or later). That merge is reverted after R2 as Track A item 0 (revert MR, rule L13). N02 becomes A-N02 |
| A member of M is `FAIL` or unchecked in `F`, and no SHA with that row PASS exists | **No acceptable SHA.** Nothing is reverted to force a release. The late rule applies |
| K04 conversion not done | Not an R2 problem. It moves to Sunday |
| An MR pipeline failed before any merge | Not a revert case (1.2). Fix on the branch or park it |

**Late rule (the only one).** R2 is pushed at **13:30 or not today**: no 30-minute extension, no 14:30 push, no Monday 09:00. If no acceptable SHA exists at 13:00, the owner chooses (D14): **(a) a Monday push at 12:00**, after Khushi's 10:00 check, by the same SHA rule (default), or **(b) fold R2 into R2.1** (Tue 12:00). Track A and B start at 14:00 either way. F02's deadline (Tue 20:00) does not move, so under both options the owner confirms by Tue 18:00 that F02 is in production.

`CL` gives GO or NO-GO after reading `R2-PACK.md` and the read-only review. `ORC` never decides alone.

**`R2-PACK.md` contents.** The R2 SHA and its short form; proof it is a fast-forward (`git merge-base --is-ancestor gitlab/main <R2>`); the `next` pipeline of that exact SHA (all jobs, deploy, health at its own deploy); the registry proof (PG-2); the exact commit list `main..R2` (`git log --oneline gitlab/main..<R2>`) joined to the manifest; the three new migrations with their DOWN comments; the PASS table (W1 to W13 with their states, including DEFERRED); what was cut and why; the F02 before snapshot and the **inverse proof PG-1**; the recovery steps (4.9).

### 4.9 R2 release steps (owner)

**Pre-push gates.** All three must be PASS in `R2-PACK.md` before the push:

- **PG-1: F02 inverse proof.** The migration `20261009150000_meeting_day_scheduling_for_all` sets `useMeetingDayScheduling = true` and `nextScheduledAt = NULL` on **every** `BniFetchSchedule` row and changes the column default to true. `ORC` derives `f02-inverse.sql` from the 13:05 before snapshot: per row, restore `useMeetingDayScheduling` and `nextScheduledAt`; set the column default back to false. (`isEnabled` is untouched by the migration. `lastScheduledAt` is untouched and is moved by the worker after the restart, so it is **not** restored.) Proof on a throwaway `docker run --rm` Postgres: apply the migrations up to the one before `20261009150000`, insert the snapshot rows (ids, flags and timestamps only), apply the F02 migration SQL, check the rewrite, run the inverse, check that the rows and the default equal the snapshot. Receipt `prod\f02-inverse-proof-<time>.txt`. The harness is written in the morning against synthetic rows; only the data is swapped at 13:05 to 13:25. **The inverse is proved before the push, not after the release.**
- **PG-2: registry proof** for `S` (P14 (c)).
- **PG-3: ancestor proof** (`git merge-base --is-ancestor`).

**Prerequisites**, all true: GO from `CL`; Deepak settled (D2); the before files saved (`schedule`, `active-members`, `jobs-history`, `catalog-prod`) under `artifacts\ppt-saturday-20261010\prod\`; PG-1 to PG-3 PASS; production health is OK now; the owner confirms the CI variable `PRODUCTION_DEPLOY_ARMED` is `true` (**unverified here**; with anything else the `deploy` job is manual, `.gitlab-ci.yml:293-295`).

1. GitLab, project `tds/kronos`: **Settings, Repository, Protected branches, `main`: set "Allowed to push and merge" to Maintainers.** Write down the time.
2. In a clean clone or any checkout with the remote `gitlab`: `git fetch gitlab` then `git push gitlab <R2 SHA>:refs/heads/main`. It must be a fast-forward. If Git says "non-fast-forward", **stop**: do not force. Tell `ORC`.
3. **Set "Allowed to push and merge" back to No one** (immediately, before watching the deploy).
4. `git ls-remote gitlab main` shows the R2 SHA.
5. Watch the `main` pipeline. Production deploys by itself with automatic rollback of the app pair (see below for what that does **not** cover). Production health `https://bni.letsdoitsmartly.com/api/health` shows the short R2 SHA. Time it (the R1 deploy time is **unverified**; allow 20 minutes).
6. Tell `ORC` "R2 pushed `<sha>` at `<time>`". **`ORC` unfreezes `next` only when the production `deploy` job has succeeded and PC-1 has passed** (not at push). The production `deploy` and the staging `deploy-next` share `resource_group: bni-release` (`.gitlab-ci.yml:288,353`), so an early `next` merge would queue behind, or in front of, the production deploy.

**If the deploy fails, the worker misbehaves or PC-2/PC-3 fail.** What the script does (`scripts/deploy-zero-downtime.sh`): the migration runs at step 8 (`:367-370`), the app and PPT replacement and the **worker restart** at steps 9 to 11, the smoke test last (`:449-478`). On failure it keeps the previous app and PPT pair and exits 1; **the migrations stay applied and the new worker may already be running.** An image rollback never undoes data. So, in this order:

1. Do nothing by hand yet. Tell `ORC`. `next` stays frozen.
2. **Data first (owner only).** Stop `bni-worker` so that it creates and claims no job under the new schedule rule (the `dc` commands are in the Manual Operations section of `docs/DEPLOYMENT.md`; the exact command is **unverified**). Run `jobs-history.sql` from the push time: list the `BniFetchJob` rows created since the push with `status` (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`) and `triggerType`. `ORC` drafts `jobs-cancel.sql` (set only the `PENDING` scheduled rows from that list to `CANCELLED`); the owner decides on any `PROCESSING` row. Then run the proved `f02-inverse.sql` and `schedule.sql`: the result must equal the before snapshot (except `lastScheduledAt`).
3. **Code.** Two routes. **(a) Emergency, owner-operated:** the manual `rollback` job on the `main` pipeline (`.gitlab-ci.yml:380-390`, which runs `scripts/rollback.sh [tag]` on the VM; `docs/DEPLOYMENT.md` "Rollback", Options 1 and 2). It re-points to an existing image pair and touches no data. **(b) Planned:** a revert **through `next`**: revert MR on `next`, normal merge rule, `build-next` builds the images for the revert SHA, staging is checked, then the owner fast-forwards `main` to that SHA (steps 1 to 4). **A revert committed directly on `main` does not deploy**: the production `build` job only promotes images that `build-next` built for that exact SHA and refuses to rebuild it (`.gitlab-ci.yml:194-205`). `docs/DEPLOYMENT.md` "Option 3: Git revert + auto-deploy" is stale for that reason; A-DOC fixes it.
4. Restart `bni-worker` on the previous image only after step 2. Re-run PC-1 to PC-3.

### 4.10 Post-release checks (owner, with `ORC` drafting the files)

| # | Check | How | Pass when |
|---|---|---|---|
| PC-1 | Production health | Browser or `curl` on `/api/health` | Version = R2 short SHA, db connected |
| PC-2 | **F02 schedule** | `run.bat schedule.sql` (the file exists per the owner; its content is **unverified here**: it must select `chapterId, isEnabled, useMeetingDayScheduling, nextScheduledAt, lastScheduledAt` from `BniFetchSchedule`). Compare with the before snapshot. Then `jobs-history.sql` from the push time | `useMeetingDayScheduling` true for every row; `isEnabled` unchanged. If Kronos is enabled: `nextScheduledAt` is set within about 13 hours of the worker's first loop after the restart. If Kronos was **disabled** in the before snapshot, the expectation is "flag true, still disabled, no scheduled job". New scheduled jobs and imports are proved by `jobs-history.sql` at the Sunday check (4.13), because a schedule row alone cannot show that a job ran or an import succeeded |
| PC-3 | **Active members (set, not count)** | `ORC` drafts `active-members.sql` (read-only: active members with ids and names per chapter). Owner runs it before the push, 15 minutes after, and 2 hours after. `ORC` compares the **sets** | The set of active members is unchanged. Guard G50 only skips deactivation when fewer than 50 percent of the active members match in a chapter with more than 5 active members (`src/lib/import/roster-sync.ts:17-21`), so a smaller wrong loss or a substitution passes it, and a count can hide a swap. Any unexplained difference is a stop signal |
| PC-4 | **One production deck** | The **owner** generates the Kronos deck for Wed 14 Oct (LT20) in production and saves it to `prod\`. **Khushi**, the only tester, opens it in PowerPoint inside her recorded production window (D11). No one else substitutes. Without a recorded window PC-4 stays **PENDING** and production acceptance is reported as pending, not passed | The job's `slideKeys` equal the expected list derived from **production inputs** (`catalog-prod.sql`, with the Welcome Visitors formula applied to the production visitor count), no omitted-slide warning, spot checks: Ahmedabad Stats photo, a President slide, Champions, stats slides, Clubs, and **Weekly and R&T member order** against the seating the app shows (R1 shipped the ordering defect on Friday at 15:58; R2 carries the fix, !394). **Equal slide count with staging is not an oracle**: members, imports and fixtures differ. Record with the deck: SHA, theme, meeting date, data cutoff (latest import per report type), catalog hash |
| PC-5 | **Production K04 conversion** (owner-run) | Only if staging steps 0 to 8 (4.5) passed, PC-4 passed, a Khushi production window is recorded (D11) and the Chapter Admin has agreed that nobody edits Kronos slides until it is finished. Report, dry-run, apply, with the report taken **inside the same exclusive window** (within 30 minutes of the apply); a drift error means a new report. The owner saves the pre-apply and post-apply decks to `prod\`; `ORC` compares the files offline. The rollback rehearsal on production is the same: before any edit of an original. Khushi looks at the converted slides read-only | Converted count equals the report; comparison zero for converted copies; if anything looks wrong: `--rollback <backup>` at once. If no Khushi window is recorded the conversion is deferred and production acceptance is reported as pending |
| PC-6 | N02 on production (if in `S`) | The owner generates once | One file |
| PC-7 | Deepak (if D2 = surname) | `ORC`-drafted `deepak-check.sql`: the row is ACTIVE, last name exact, `waitingForBni` true | As expected |

**Rollback notes for the owner.** Code and data recovery are in 4.9. K04 via the backup file and `--rollback` (only before the first edit of an original or a role). Do the data rollback first when both are needed.

### 4.11 If the morning runs late

1. **12:00** is the last merge-cycle start; **13:00** the cut; **13:30** the push or not today. Release what passed (4.8).
2. **Never cut:** the members of M in the form that passed, F02 (deadline Tue 13 Oct 20:00), N01 with its warnings.
3. **Cut first:** N02, then the K04 conversion (data step, not code), then W10 and W7's PowerPoint half.
4. If there is no acceptable SHA, the **late rule** in 4.8 applies; there is no second chance at 14:30. Track A and Track B start at 14:00, except that `next` is unfrozen only as 4.9 step 6 says (on a pushed R2) or from the moment the owner chooses the late rule. Test-file-only work already built may merge at that time.

### 4.12 Owner SQL and production steps: one list, with a time and a name (rule L8)

Agents never run production SQL or write to production. The owner runs each file with `C:\Users\Administrator\prod-checks\run.bat <file.sql>` and saves the output under `artifacts\ppt-saturday-20261010\prod\`. `ORC` drafts the files and does not run them.

| When (IST) | Who | File | Purpose | Result goes to |
|---|---|---|---|---|
| By 09:30 | Owner | none | D2: Deepak's exact BNI surname, or skip | Chat |
| 12:30 (if D2 = surname) | Owner | `deepak-update.sql`, then `deepak-check.sql` | One-row update (id `85d1472e...`): set the exact last name, ACTIVE, `waitingForBni` true. Check shows the row | `prod\deepak-check-<time>.txt` |
| 13:05 | Owner | `schedule.sql` | **Before** snapshot of `BniFetchSchedule` (F02 rewrites every row); the inverse is derived from it | `prod\schedule-before-<time>.txt` |
| 13:05 | Owner | `active-members.sql` | Active members (ids, names) per chapter, before | `prod\active-before-<time>.txt` |
| 13:05 | Owner | `jobs-history.sql` | Latest `BniFetchJob` and `BniFetchHistory` rows, before (reference for "since the push") | `prod\jobs-before-<time>.txt` |
| 13:05 | Owner | `catalog-prod.sql` | Enabled Kronos slide definitions by key and order (expected list for PC-4) | `prod\catalog-<time>.txt` |
| 13:25 to 13:30 | Owner | none | R2 push (4.9) | Chat |
| 13:50 | Owner | `schedule.sql` | After snapshot (PC-2) | `prod\schedule-after-<time>.txt` |
| 14:00 and 16:00 | Owner | `active-members.sql` | PC-3 (set comparison) | `prod\active-after-*.txt` |
| 14:30 | Owner | `clubs-data.sql`, `saved-decks.sql` | Check-only batch 2 production reads: L09 (rows with `lifetimeSponsorships` in the latest month) and K01 (default saved deck) | `prod\clubs-*.txt`, `prod\saved-decks-*.txt` |
| 14:30 to 16:00 | Owner | K04 CLI | PC-5 production conversion (only with the conditions in PC-5) | `prod\k04-*` |
| Sun 14:00 | Owner | `schedule.sql`, `jobs-history.sql` | About **24 hours** after the push: new `SCHEDULED` jobs, imports, moved `lastScheduledAt` (4.13) | `prod\schedule-sun-<time>.txt`, `prod\jobs-sun-<time>.txt` |
| Tue 22:00 | Owner | `jobs-history.sql` | Lock receipt (4.13) | `prod\jobs-lock-<time>.txt` |
| After R2 | Owner | none | Rotate the credentials exposed in the legacy test file seen on Friday (D8) | Chat |

### 4.13 Wednesday readiness: named, timed receipts (new)

Software release is not Wednesday acceptance. These receipts are the ones that show the Wednesday deck is right. Each has an owner, a time and a failure response.

| When (IST) | Who | Check | Pass when | If it fails |
|---|---|---|---|---|
| Sat 14:00 to 14:30 | Owner, Khushi | PC-1 to PC-4 (4.10) | As 4.10 | Recovery 4.9 |
| Sun 14:00 (about 24 h after the push) | Owner runs `schedule.sql` and `jobs-history.sql`; `ORC` compares | F02 in effect | Flag true on every row; if Kronos is enabled: at least one `BniFetchJob` with `triggerType = 'SCHEDULED'` created after the push, status `COMPLETED`, and `BniFetchHistory` rows with `success = true` and an `importBatchId`; `lastScheduledAt` moved. (Disabled Kronos: flag only) | `ORC` reads `lastError` from the file; the owner triggers one fetch from the app's own screen and the check repeats by 18:00 |
| Mon 10:00 | Khushi | Monday checklist on staging (5.6) | Rows PASS | Row not released (5.1) |
| Tue 12:00 | Owner | R2.1 push, then PC-1 to PC-4 again within 2 hours (Khushi inside her window, D13) | As 4.10 | Recovery 4.9 |
| Tue 20:00 | | Deploy freeze starts | No push of any kind | |
| Tue 21:30 to 21:45 | Owner reads the production worker log with `ORC` on a call | Lock job | The log shows `RT lock job created` and then `RT lock job completed and is an effective lock` (the evidence named in the F02-MIN spec, verification (c)) | Owner starts the response below |
| Tue 22:00 | Owner | `jobs-history.sql` from 21:00 | A `COMPLETED` lock-related fetch after 21:30 with `success = true` history rows; no `FAILED` fetch since 21:00 | Owner triggers a fetch from the app's own screen, re-checks by 23:00. No deploy after the freeze: **data and regeneration only** |
| Wed 08:00 | Owner generates the **final deck**; Khushi checks it | Final retained deck | Saved as `prod\final-wed-14oct.pptx` with its SHA-256 and five recorded facts: meeting date (Wed 14 Oct), theme (LT20), source version (SHA from production health), data cutoff (latest import per report type), catalog hash. The slide list matches the production expected list (4.10 PC-4). Khushi plays the timers and videos in a PowerPoint slideshow | Owner chooses between regenerate, the last good deck, or presenting the flagged deck; the choice is written down |

The failure response, the tester windows and the Wed 08:00 slot are decision **D13** (section 9).

---

## 5. Track A: merged to `next`, candidate for R2.1 (release by Tue 12:00)

### 5.1 Rules

- Starts when `next` is unfrozen: 14:00 at the earliest, **after the production `deploy` job has succeeded and PC-1 has passed** (4.9 step 6), or from the moment the owner chooses the late rule (4.8). Exception: **test-file-only work and read-only checks may be built in the morning**; they merge after R2.
- **Item 0 (only if needed):** the revert MR of a post-`F` merge that FAILed its row (4.8). It is the first merge, normal merge rule, with rule L13 afterwards.
- Every item is **one MR from the current `next`**, merged one at a time under section 1.2, with its automated verdict in `LEDGER.md` before the next merge.
- **19 items** = the 17 asked for (M09, stat icon picker, the 10 check-only items, the 4 flaky tests, !393) plus **A-DOC** (stale staging host in two runbooks, from lesson L14, and the stale rollback "Option 3" in `docs/DEPLOYMENT.md`) and **A-HARNESS** (promote the reviewed acceptance harness into the repo; lessons L6 and L16; first Sunday merge at 10:00, `ORC` owner, D12). N02 joins as **A-N02** only if it misses R2. A check-only item that proves "works" costs no merge, unless it leaves a guard test (grouped into one test-only MR, A-GUARD).
- **Khushi's Monday PowerPoint check (starts 10:00)** is the human half. A row is released in R2.1 only when automated and human halves are both PASS. A row not PASS by **Tue 09:00** is reverted from `next` (revert MR, rule L13) so that R2.1 = a tip made of PASS rows only.
- No item changes the schema. (Checked: none of the specs below needs a migration.) If one does, it moves to Track B.

### 5.2 Build items

| ID | What and why | Spec source | Owned files (one lane at a time) | Tests first | Worker | Automated staging acceptance (oracle) | Khushi, Mon |
|---|---|---|---|---|---|---|---|
| **A-F1** | **Fix the four flaky tests properly.** Find the cause of each; no weakened assertion. (a) `src/app/layouts/components/__tests__/ThemeTab.settings.test.tsx:392` "limits the rows to 10": 10 clicks and a save under the default 5 s test timeout (`vitest.shared.ts:14-18` sets none). Likely cost: `screen.getByRole("button", {name: "Add area"})` queried 10 times in a large DOM; query once and reuse the node. If still above 2 s locally, an explicit timeout with a comment giving the measured time. (b) `ppt-service/tests/test_transcode_async.py:164-170`: a fixed `time.sleep(0.1)` then one GET expecting READY from a daemon thread (`ppt-service/app.py:346-372`). Replace with a bounded poll (10 s deadline, 20 ms steps) until the status leaves QUEUED or RUNNING, then the same assertion; check the sleeps at lines 67 (0.5 s) and 101 (0.7 s) for the same race. (c) `src/components/signup/SignupWizard.test.tsx:52` "persists a stable key before checkout...": two full `fillSignup()` runs and `findByRole("alert")` with the default 1 s wait; failed in pipeline 2257 job 9314. Reproduce first, then remove the time source (setup with no typing delay, explicit async wait). (d) `src/app/admin/vouchers/page.test.tsx:153` "persists selected scopes when a synthetic voucher is saved and reopened": failed in pipelines 2207 and 2260 (job 9334). Same method | Owner brief (3 tests); `friday-lessons.md` L4 (4th test); FRESH-PROGRESS lines 43 and 84 | The four test files only. No product code | The reproduction is the first test: run the test 30 times under CPU load (the rest of `npm run test:unit` running beside it; for Python, 30 runs in Docker `--rm` with parallel load). Record fail counts **before** the fix | SB-2 (built 09:30 to 12:30, held; merged first after R2). Review: Sol read | Oracle is a count: **0 failures in 50 consecutive runs under load** for each test (30 for the Python one), recorded in the MR. Then CI green. Then the next 5 `next` pipelines show none of the four failing; if one does, reopen | none |
| **A-393** | **LT `allowedPages` fix** (!393, draft, branch `gitlab/fix/lt-allowed-pages-normalize`, head `8bd9a4f6`). Slashless values such as `showrunner` redirect to `/kronosshowrunner`. Adds `normalizeAllowedPages` (`src/lib/roles/allowed-pages.ts`, new) and applies it in the LT user create and update schemas and in the JWT build (`src/lib/auth.ts`). 6 files, 238 lines added | `git show gitlab/fix/lt-allowed-pages-normalize`; Friday lesson L3 | `src/lib/auth.ts`, `src/lib/roles/allowed-pages.ts`, `src/lib/validations/lt-user.ts`, three test files (`allowed-pages.test.ts`, `auth-live-session.test.ts`, `lt-users/__tests__/routes.test.ts`). Its merge base is the old `c1a0f59b`; `ORC` rebases it in the morning | The branch already has its tests; they must pass on the rebased head | `ORC` rebases and does all the git; **if the rebase conflicts, a Sol builder (the SB-3 reserve, edit-only, inside the worktree) resolves the conflicting file contents**, then `ORC` continues the rebase and sends the diff to review. `ORC` never edits the files. **Astra ultra read-only review** (it touches sign-in): double-slash and dot-segment inputs, an id that maps to a page the user did not have, anything that widens access | With the CA login create a `Test ` LT user with `allowedPages: ["showrunner", "/slide-manager/"]` (**unverified that CA may create LT users on staging**). Oracle: the stored list is `["/showrunner", "/slide-manager"]`; signing in as that user and opening `/kronos/showrunner` loads (no redirect to `/kronosshowrunner`). Existing SR and LT logins still reach their pages. Delete the `Test ` user | Sign in as the Showrunner login: Showrunner and Slide Manager open |
| **A-M09** | **Remove the red card at the start of the Weekly Presentation.** Check first (CR-1, from the candidate deck): list every filled autoshape with fill `C8102E` on `slide_45_weekly_presentation_title`, the first `slide_46_weekly_presentation` card and `slide_47_did_we_skip`, with box, z-order and whether a text frame sits on it. Hypothesis: the seeded layout element `bni-next-bar` (rect 0.5, 6.2, 12.333 x 0.6, `#C8102E`; `prisma/migrations/20260905140000_backfill_master_layouts_rich_bni/migration.sql:652,667`) is painted on top of the card because chrome is rendered after the builder (`ppt-service/slide_templates.py:365-368`). Fix by evidence: (1) chrome behind content (helper `send_chrome_to_back`); (2) skip the element when `next_presenter` is empty (`master_layout.py`, `render_chrome`); (3) if the layout row is wrong, a data edit in the layout editor, not code | `2026-10-09-ppt-gap-specs.md` section 6.2 | `ppt-service/slide_templates.py`, `ppt-service/master_layout.py` (only if needed), new `ppt-service/tests/test_weekly_chrome_paint_order.py` | The new test: every `C8102E` shape in that box comes before all text boxes in `slide.shapes`, or no red rectangle exists when `next_presenter` is empty. Fails today if the object is the bar | SB-1 (after R2, about 2 h). Review: Sol read | Generate with the CA login. Oracle: on the three slides no unexplained `C8102E` shape (each is behind text or carries text); **every other slide identical** to the pre-merge deck (text, boxes, photo boxes; extraction tool from the harness) | First three Weekly slides: no red card; next-presenter text readable |
| **A-ICON** | **Stat icon picker. Conditional**: only if W12 says icons are missing **and** the owner answers D5 yes. `StatListField.tsx` has only value and label inputs and `DEFAULT_MAX = 6` (`:28`); the renderer draws an icon only when `icon` is set (`ppt-service/templates_content.py:285-338`, per spec; unverified at `753b5e4f`). Add a select over the 15 icons in `ppt-service/static/assets/icons/` (15 `*_icon.png` files, checked), stored as `icon` on each row | `2026-10-09-ppt-task-triage.md` B.5 item 4; `2026-10-09-ppt-phase2-change-plan.md` T14 | `src/app/(dashboard)/[chapterSlug]/slide-manager/fields/StatListField.tsx`, `fields/types.ts`, new `src/lib/ppt/stat-icons.ts`, tests `fields/__tests__/StatListField.test.tsx`, `tests/unit/stat-icons.test.mjs` | `stat-icons.test.mjs`: the list equals the `*_icon.png` files. `StatListField` test: the select shows 15 options and writes `icon` | SB-2. Review: Sol read | SR login: open the edit link, pick an icon on row 1, save, Generate. Oracle: slide 28 has one more picture shape in that row and its image hash equals the chosen file; restore the original value | Slides 28 and 29 show icons; text fits |
| **A-N02** | N02 one download, **only if it missed R2** (4.6) | gap specs section 4 "Task N02-MIN" | as 4.6 | as 4.6 | SB-1 | as 4.6 | W13 |
| **A-GUARD** | Test-only MR for the checks that prove "works": M06 (`ppt-service/tests/test_selected_member_masters.py`, `test_rnt_card_unchanged.py`), M08 (`test_timers_in_every_order.py`), J11 (`ppt-service/tests/fixtures/lt20_keepout.json` and a case in `test_p11_keepout.py`), J07 (`test_video_layouts_clear_of_chrome.py`) | gap specs 6.1, 6.9; Phase 1 Task 7; Phase 3 J07 | the files named | The tests are the checks (section 5.3) | SB-1 | Linux pytest in CI | none |
| **A-DOC** | Fix the stale staging host in `docs/runbooks/test-member-form-pipeline.md:4` and `docs/runbooks/bni-staging-hourly-backup.md:3` (both still call `bni.letsdoitsmartly.com` staging; it is production). Also `docs/DEPLOYMENT.md` "Rollback, Option 3: Git revert + auto-deploy": replace it with the working recovery routes (the manual `rollback` job; or a revert merged through `next` and fast-forwarded to `main`), because a revert committed on `main` is refused by the production `build` job (`.gitlab-ci.yml:194-225`). Oracle: no remaining "staging" next to a `bni.` or `kronos.` host in either runbook, and `DEPLOYMENT.md` no longer says that a revert pushed to `main` auto-deploys | `friday-lessons.md` L14; Astra review (finding 3) | the two runbooks and `docs/DEPLOYMENT.md` | none (docs) | SB-2 | none | none |
| **A-HARNESS** | **Promote the reviewed acceptance harness into the repo** (lessons L6 and L16): copy the hash-verified `harness\` folder (P8) to a repo folder such as `scripts/acceptance/`, with its offline tests, the summary generator `make_summary.py` and a README that says which scripts touch staging. Scripts never log emails or passwords. **Scheduled: Sunday 10:00, the first Sunday merge (D12)** | Friday lessons L6, L16; Astra review (lessons table) | new files under the chosen folder only; no application files | its offline tests (43 at Friday's count) run in CI as they run locally | SB-2 | Offline tests green in CI; a grep for `@` followed by a domain and for password strings finds nothing in the folder | none |

### 5.3 The 10 check-only items

**Method.** Each item ends in one of: **WORKS** (evidence attached, no code, at most a guard test in A-GUARD), **FIX** (a ticket `T-<ID>` with the failing evidence, owned files and a worker, built in Track A), **BLOCKED** (needs an owner answer or a production read), **NOT-TESTABLE** (with the reason). "Works" needs evidence made **on the SHA under test**; evidence from another SHA is void. Verdicts go into `checks\<ID>.md` with: what was checked, how (command or script path), evidence files, the SHA of the deck or staging version, verdict, who, time (IST).

**Batch 1, morning, no staging change** (`CR-1`: Claude Haiku scouts reading the candidate deck `R2-candidate-<F7>.pptx` with python-pptx; one scout per two items): M06, L12, L15, L06 (deck part), L09 (deck part), M08 (normal order). **Batch 2, after R2** (`ORC` for staging reads, SB-1 for tests, owner for production SQL): J11, K01, J07, L11, M08 (orders), L06 and L09 production parts.

| ID | Item | What to check | Evidence and oracle | Spec source | Notes |
|---|---|---|---|---|---|
| **M06** | R&T order: 1-2-1s, then Referrals, then CEUs | On five R&T slides, sort the stat text boxes by `left` (video layout) or `top` (photo layout) in the LT20 layout, the legacy layout and a card with product media | Oracle: labels read `1-2-1s`, `Referrals`, `CEUs` in that order. Code: swap at `ppt-service/templates_weekly.py:769-777`; legacy video `:1663-1678`. Layout slot names still say Referrals first (`member-card-layouts.ts:473-475`), which is fine if the renderer swaps | gap specs 6.1 | Commit `9ee94300` is said to have built it. Verdict probably WORKS plus a guard test |
| **M08** | Weekly and R&T keep their timers in every slide order | Count the countdown movie shapes per card slide: candidate deck (normal order) and a local `generate_full_deck` run for Weekly then R&T, R&T then Weekly, and with other slides between | Oracle: exactly one timer movie per card slide, equal to the number of cards. Check the ppt-service log for `could not render weekly countdown movie` (`templates_weekly.py`, near the countdown code) | Phase 1 Task 7 | Needs ffmpeg: Linux Docker image. Mutating Kronos order on staging is **not** done |
| **J11** | LT20 keep-out value | `GET /api/chapters/<id>/theme-presets/<LT20 preset id>` on staging; owner SQL on production | Oracle: `settings.keepOutZones[0].widthIn == 2.588` (not 2.5881). The 6 Oct preset ids may have changed after the swap: **unverified**, `ORC` lists the presets first | gap specs 6.9 | If 2.5881: data edit through the Themes screen (staging by `ORC` with the CA login; production by the owner after R2) plus the guard fixture and test |
| **L11** | Renewals slide boxes | `slide_71_st_renewals` with 1, 2 and 3 filled columns; 13 names in one column | Local: `ppt-service/tests/test_r6_renewal_columns.py` plus a LibreOffice render labelled "not PowerPoint". Deck: the candidate deck's actual slide. Oracle: one frame per filled column, 0.30 in apart, names inside frames, two inside-frame columns above 12 names (`templates_misc.py:906` `_base_renewal_columns`) | Phase 1 Task 11 | Khushi looks at the real slide in PowerPoint on Monday |
| **L12** | Total Annual Investment title overlap | In the candidate deck (LT20), slide key `slide_72_total_annual_investment`: title bottom against first card top | Oracle: `title.top + title.height + 0.10 in <= first_card.top`. Code: `templates_misc.py:1107` `build_investment_card_slide`. New case in `ppt-service/tests/test_investment_card_headers.py` | Phase 1 Task 12 | If it fails: move `card_top` or shrink card height; never cut text |
| **L06** | Birthday announcements from the profile | Is there a birthday inside the window (day after the meeting to the next meeting day, here Thu 15 to Wed 21 Oct) in the candidate deck? Name, `dd-Mon`, photo | **Known gap:** `src/lib/ppt/generators/birthdays.mjs:122` selects only `dateOfBirth` and `memberPhotoUrl`, and `:140` passes only `photo`, so the crop fields (`photo_crop_x/y/zoom`) are not passed. Oracle for the fix: a profile with crop values yields cards with those keys (`tests/unit/birthday-generator.test.mjs`) | Phase 1 Task 10 | Expect FIX (S): add the three crop fields to the select and the card. Real birthdays depend on scrubbed staging data |
| **L09** | Clubs and Recognition slides | The six club slides in the candidate deck. Expected list computed by `ORC` from the data: latest month, members by tier | W6 is the same evidence. Code: `src/lib/ppt/generators/rules-based.ts:555` reads `lifetimeSponsorships` for the latest month only; there is no fallback to an earlier month. Oracle: slides list the expected members; empty tiers emit no slide | Phase 3 L09 | Production needs a sponsor import after R2; owner SQL `clubs-data.sql` (read-only count of rows with `lifetimeSponsorships` in the latest month). If zero: BLOCKED on data, not a code fault. FIX candidate: fall back to the latest month with data and add a generation warning |
| **K01** | Add Slide syncs and numbers correctly | (1) Does Kronos have a default saved deck? Owner SQL `saved-decks.sql` on production and `ORC` on staging (`SELECT "chapterId", name, "isDefault", "updatedAt" FROM "PptSequence"`). (2) On the second test chapter add one slide of each type, leave Image and Video without media, Generate | Oracle: every slide with content is in the deck at the position Slide Manager shows after Generate; media-less slides are named by the N01 warning `SLIDE_SKIPPED_MISSING_MEDIA`; a slide left out by a saved deck is named by `SLIDE_NOT_IN_DECK_ORDER` (both now exist) | Phase 1 Task 5 | Saved decks are UX/REBUILD work (Phase 2 T3) and stay off `next` until after Wed 14 Oct, so K01 is only checked and, if needed, fixed minimally in `auto-generate/route.ts`; the fix depends on the SQL answer. `Test ` slides removed afterwards. Second test chapter's catalog: **unverified** |
| **J07** | Video layouts clear of header and footer | Write the failing test first: four variants x (Theme A, LT20 with keep-out zones) x (16:9, 9:16 stub video) | Oracle: for the three framed variants the movie box does not intersect the chrome rectangles (Theme A: y outside 1.21 to 6.41 in; LT20: the keep-out zones and the footer band from y about 6.18 at x 11.567); aspect within 1 percent; full-slide variant has `chromeMode: "none"` and no chrome shapes. If it passes: WORKS. If it fails: FIX (M) | Phase 3 J07 | The helper `deck_geometry.py` is part of M0 (Track B) and is **not** on `next`; the test carries its own small box helper |
| **L15** | Slide-specific fixes (one sweep) | Seven rows: slide 148 date "29 July 202"; slides 42 and 43 number and icon overlap; slides 234 and 236 frame lines cross titles; Welcome title centred; slide 45 spacing; slide 142 missing value; slide 114 width margin | For each row write `gone`, `still there` or `cannot find` with the **slide key** (the old numbers do not match the new deck; keys come from the job's `slideKeys`). Oracle per row: the speaker-rotation date shows in full; no overlap; the Welcome title centred (`ppt-service/tests/test_welcome_slide_layout.py`); gap at least 0.10 in | Phase 1 Task 13 | Content rows (142, 237) go back to the owner, not code. Each "still there" row becomes its own small ticket with a failing test |

**If an item becomes a FIX ticket** (owned files are the only files the builder may edit; the gate is section 1.2 step 3, with Linux pytest in CI for Python; the automated staging acceptance repeats the item's own oracle above on the new deploy):

| ID | Who gathers the evidence | Owned files if FIX | Tests first | Khushi, Mon (PowerPoint) |
|---|---|---|---|---|
| M06 | `CR-1` Haiku (deck) | the one wrong path in `ppt-service/templates_weekly.py` | `test_selected_member_masters.py` vertical-stack case; `test_rnt_card_unchanged.py` | Five R&T slides: 1-2-1s, Referrals, CEUs |
| M08 | `CR-1` (deck), SB-1 (test) | `ppt-service/templates_weekly.py`, `ppt-service/full_generation.py` as the evidence points | `test_timers_in_every_order.py` | Slideshow: the timer starts on each card slide |
| J11 | `ORC` (staging GET), owner (production SQL) | none (data edit); fixture and test only | `ppt-service/tests/fixtures/lt20_keepout.json` + `test_p11_keepout.py` | none; title clear of header art measured by `ORC` |
| L11 | SB-1 (pytest), `CR-1` (deck) | `ppt-service/templates_misc.py` around `_base_renewal_columns` | `test_r6_renewal_columns.py` with the failing case | Renewals slide with 1, 2, 3 columns |
| L12 | `CR-1` (deck) | `ppt-service/templates_misc.py` (`card_top`, `card_height` in `build_investment_card_slide`) | `test_investment_card_headers.py` | Title clear of the cards by 0.10 in |
| L06 | `CR-1` (deck), `ORC` (data) | `src/lib/ppt/generators/birthdays.mjs` | `tests/unit/birthday-generator.test.mjs` (crop fields) | Birthday slide: names fit, crop matches the profile preview |
| L09 | `CR-1` (deck), owner (production SQL) | `src/lib/ppt/generators/rules-based.ts` club block | `src/lib/ppt/__tests__/rules-based-clubs.test.ts` | Club slides list the expected members |
| K01 | `ORC` (second test chapter), owner (SQL) | `src/app/api/ppt/auto-generate/route.ts` (default saved deck only) | `route-job-submission.test.ts` or `route-deck-type.test.ts` | Add a Text slide, Generate, find it at the shown number |
| J07 | SB-1 (test) | `ppt-service/linked_layout.py` or `theme_keepout.py`, `templates_content.py` as the failing test points | `test_video_layouts_clear_of_chrome.py` | Footer and logo corners of the video slides |
| L15 | `CR-1` (deck) | the template file and test of each "still there" row | one pytest per fixed row | Each fixed slide |

`templates_misc.py` is shared by L11 and L12: SB-1 does them one after the other. Everything else has one owner at a time.

**Fix tickets.** `CL` and `ORC` merge the verdicts into `checks\TICKETS.md` at checkpoint CP2 (15:00): ticket id, item, evidence, owned files, size (S, M), worker, priority (blocks the Wednesday deck, or not). Priority order for building: anything that would damage the Wednesday deck first, then the rest by size.

### 5.4 !393 in detail

1. Morning (`ORC` for git, a Sol builder for content): fetch `gitlab/fix/lt-allowed-pages-normalize`; rebase onto `F` (`ORC`). If it conflicts, `ORC` stops at the conflict and a Sol builder (edit-only, in that worktree, only in the six files) resolves the contents; `ORC` stages and continues (`ORC` does not edit the application code, including `src/lib/auth.ts`). Then `ORC` runs lint, tsc and the three test files.
2. Morning (`CR` Astra, read-only, ultra): review the rebased diff for sign-in risks (brief in Appendix C).
3. 14:45 (after the flaky MR): MR to `next` (the existing !393 is a draft; `ORC` marks it ready or opens a new MR with the same commit), merge cycle, staging acceptance (table above).
4. Why early: Friday's Showrunner login broke on exactly this (slashless `allowedPages`) and cost 1 h 47 min of test setup (lesson L3). Every later `Test ` user and every Track B role test depends on it.
5. Related: T13's `add-showrunner-pages` script (Track B) edits `allowedPages`; it must call `normalizeAllowedPages`.

### 5.5 File ownership in Track A (no two lanes on one file)

| Files | Owner while the item is open |
|---|---|
| `src/app/layouts/components/__tests__/ThemeTab.settings.test.tsx`, `src/components/signup/SignupWizard.test.tsx`, `src/app/admin/vouchers/page.test.tsx`, `ppt-service/tests/test_transcode_async.py` | SB-2 (A-F1) |
| `src/lib/auth.ts`, `src/lib/roles/allowed-pages.ts`, `src/lib/validations/lt-user.ts` | `ORC` does the git for A-393; a Sol reserve builder edits only to resolve conflicts |
| `ppt-service/slide_templates.py`, `master_layout.py`, `templates_weekly.py`, `templates_misc.py`, all new `ppt-service/tests/test_*` files for M09, M08, J07, L11, L12 | SB-1 |
| `src/lib/ppt/generators/birthdays.mjs`, `src/lib/ppt/generators/rules-based.ts` (club block only), `tests/unit/birthday-generator.test.mjs` | SB-2 |
| `StatListField.tsx`, `fields/types.ts`, `src/lib/ppt/stat-icons.ts` | SB-2 (A-ICON); then T14 on the trunk |
| `src/hooks/usePptGenerationJob.ts`, `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx` (+ tests) | SB-1 (A-N02 or 4.6) |
| The two runbooks and `docs/DEPLOYMENT.md` | SB-2 (A-DOC) |
| The new acceptance-harness folder in the repo (name chosen in A-HARNESS) | SB-2 (A-HARNESS, Sunday) |

The dependency map (`2026-10-09-ppt-dependency-file-map.md` section 3) lists no conflict between these and Track B except `StatListField.tsx` and `stat-icons.ts` (T14) and `preview-slide` / `chapter-layout-injection.ts` (T13, M1).

### 5.6 Track A merge order, acceptance and release

**Planned order** (a cycle starts when its MR is ready and the previous verdict is in; an empty slot is not filled with off-plan work): 0 the revert of a failed post-`F` merge, if any; 1 A-F1; 2 A-393; 3 A-N02 or the first FIX ticket; 4 A-M09; 5 further FIX tickets (Wednesday-deck risks first); 6 A-ICON (if D5 yes); 7 A-GUARD; 8 A-DOC. At 40 minutes per cycle from 14:05 this is 8 cycles, to about 19:25 (9 if item 0 exists, which pushes A-DOC to Sunday). **Sunday 10:00: A-HARNESS**, then whatever is left, merges stopping at 18:00 (D12).

**R2.1.** Monday **10:00** Khushi runs the Monday checklist (written by `ORC` at 21:00: for each merged item, what to click, expected result, oracle). Monday 18:00 `CL` and `ORC` fix the R2.1 candidate: the `next` tip made only of PASS rows, chosen by the same rule as 4.8 (manifest, own verdict, registry images, fallback SHA). The owner releases by **Tue 12:00** with the same steps as 4.9 **including the pre-push gates PG-1 to PG-3** (the F02 inverse is moot if F02 shipped in R2; the recovery steps still apply). If the tip is not all PASS by Tue 09:00, revert the failing rows (rule L13); the tip after the revert needs its own green pipeline, deploy and ledger row by 11:00, otherwise R2.1 is the last all-PASS SHA before the failing row. **R2.1 production acceptance is scheduled, not implied:** after the Tue 12:00 push the owner repeats PC-1 to PC-4 within 2 hours with Khushi inside her recorded window (D13) and records the result (4.13). Tue 20:00 deploy freeze until the 21:30 lock has completed.

---

## 6. Track B: branch `build/after-wed` only (merged into `next` Thu 15 Oct at the earliest)

### 6.1 How the branch works

| Rule | Detail |
|---|---|
| Trunk | `build/after-wed`, created by `ORC` at 14:30 from the `next` tip |
| Feature branches | `wip/after-wed-<item>`, cut from the trunk tip, one per item. (They cannot be named `build/after-wed/<item>`: Git cannot hold a branch and a folder of the same name.) |
| MRs | Feature branch -> `build/after-wed`. **Never** an MR with target `next`. MR pipelines run for any merge request (`.gitlab-ci.yml:40-48`), so CI is the full gate here too. The trunk never deploys (only `main` and `next` branch pipelines do) |
| Merging into the trunk | `ORC` rebases the feature branch onto the trunk and fast-forwards. At most 1 Track B MR pipeline runs while a Track A `next` pipeline is running (CI has four slots; see 8.4) |
| Staying current with `next` | `ORC` rebases the trunk onto `next` at fixed points only: **17:30 and 21:00**, and straight away after a Track A merge whose files overlap Track B's (`git diff --name-only`). Before each rebase `ORC` saves a checkpoint branch `checkpoint/after-wed-<time>` (Friday used this) and uses `--force-with-lease` with the expected SHA. Open feature branches are then rebased onto the new trunk, and each gets its focused tests rerun straight after (the evidence of an earlier green MR pipeline does not survive a rebase) |
| Never into `next` before Thursday | The trunk -> `next` MR does not exist until Thursday and is opened as a **Draft** (GitLab blocks merging a Draft; structural prevention, not a promise). `ORC` refuses any steering that asks for it before the owner says so in writing |
| Migrations | Folder names are provisional (`20261010...`). They are **renamed at the Thursday merge** to a timestamp after the then-latest migration on `next`, with identical content. Reason: an R2.1 or hotfix migration could otherwise sort after a name already applied |
| Done on Saturday means | Tested on the branch (focused tests, the item's CI MR pipeline green), reviewed by Astra ultra read-only with no blocking finding, pushed, and written into the ledger as "branch-done" **on the final rebased tree**. The trunk and the open feature branches are rebased at 17:30 and 21:00, and a push to the trunk runs no pipeline (`.gitlab-ci.yml:40-48`), so a green MR pipeline from before a rebase is **void** as evidence. After the 21:00 rebase `ORC` reruns, for every item marked branch-done, `lint`, `npx tsc --noEmit`, the item's focused tests and, where the item touches the database or routes, `npm run test:db` on a throwaway Postgres (the **final integrated-tree gate**, 21:00 to 21:45). An item whose gate was not rerun is reported as "implemented; integration verification pending", never as branch-done. Track B stays behind the Wednesday-critical Track A work in priority (7.1). Staging acceptance happens after the Thursday merge, because staging is `next` |
| Priority and stop | In order: K04-UI, T13, T14, M0, M1. **M0 and M1 are lowest**: M1 starts only if everything above is branch-done by 19:30. Every item stops at a clean, tested boundary; a half-done item is parked on its feature branch with a `HANDOFF.md` note |

### 6.2 The five items

| ID | What | Spec source | Files | Tests first | Done on Saturday | Worker and review |
|---|---|---|---|---|---|---|
| **B-K04UI** | **Delete-all and Undo for slide copies.** The copy rows, "Follows ...", "Edit original", "Reused N Times" and the 409s `COPY_FOLLOWS_ORIGINAL` and `HAS_COPIES` are already on `next` (`slide-manager/page.tsx:189,317-321`, `[slideId]/route.ts:44,84`). Missing: archive an original with all its copies in one step, and restore them | gap specs 5.4 "Server rules" and "Slide Manager UI"; 5.5 tests 7 and 10; triage B.1 | New: `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/delete-all/route.ts`, `.../slide-definitions/restore/route.ts`, `slide-manager/DeleteWithCopiesDialog.tsx`. Edit: `src/hooks/useSlideDefinitions.ts`, `slide-manager/page.tsx`. Uses the existing `archiveBatchId` and `archivedAt` columns (migration `20261009170000_slide_copy_of`), so **no new schema and no dependency on J01**. Generation and listings already ignore archived rows (`auto-generate/route.ts:447,558`, `slide-definitions/route.ts:99`) | `delete-all-restore.pg.test.ts` (DB-gated, needs the local throwaway Postgres): delete-all archives the original and every copy with one batch id; restore returns every row to its exact earlier state including `isEnabled` and `displayOrder`; restore twice is harmless. `copy-rows.test.tsx`: deleting an original with copies opens the dialog; "Delete all (N slides)" is a separate button; "Undo" calls restore and stays on screen after 30 seconds. Route authorisation tests (`ppt.edit`) | Both routes and the dialog on the trunk; tests green incl. the `.pg` test; CI green; read-only review clean | SB-3, 14:30 to about 18:30. Review: Sol read |
| **B-T13** | **Showrunner permission model with self-assignment limits.** New capability `assignments.manage` for the Showrunner replacing `roles.manage` at the call sites that serve role holders, role definitions and slide links. Owner's earlier answer: the Showrunner may edit role definitions and give any role to anyone, including VP, every change stamped; "Give login" and Roles & Logins stay admin-only (`2026-10-09-khushi-start-here.md` section 7) | `2026-10-09-ppt-phase2-change-plan.md` T13; dependency map T13 row | `src/lib/authorization/chapter-action.ts` (`CHAPTER_ACTIONS` `:6-32`, `SHOWRUNNER_CAPABILITIES` `:94-99`), `chapter-module-action.ts`, `src/app/api/chapters/[chapterId]/designations/route.ts:91,229`, `role-definitions/route.ts`, `[roleId]/route.ts`, `[roleId]/slide-mappings/route.ts`, `reorder/route.ts`, `seed-missing/route.ts`, `src/lib/ppt/role-slide-links-route.ts:10`, `role-slide-mapping-service.ts:18`, `src/lib/roles/role-definition-mutations.ts:32`, `src/app/api/ppt/preview-slide/[slideKey]/route.ts`, `src/components/roles/role-page-options.ts`, new `scripts/ppt/add-showrunner-pages.ts`. About 16 existing tests that name `roles.manage` change. Keep the J06 narrow path (`updateRoleFieldsUnderPhoto`, exact-body rule in `role-definitions/[roleId]/route.ts`) working | See **limits** below. Plus the spec's four test files | Capability, call-site switch, limits, presets, script (dry run on a throwaway Postgres only), tests green; Astra adversarial review has no blocking finding | SB-2 from about 16:30 (after its Track A items). Review: **Astra ultra, adversarial** |
| **B-T14** | **Central Global and India stats with icons and a chapter override.** P: `PlatformSettings.deckStats Json?` (additive, DOWN comment), platform action `deck-stats.manage` for Super Admin (`chapter-action.ts:59-92`), API `GET/PUT /api/admin/deck-stats`, a card on `src/app/admin/global-settings/page.tsx`, `src/lib/ppt/stat-icons.ts` (the 15 icons). Q: `build-chapter-generated-slides.ts` loads the platform values and applies the chapter's own only when `config.statsOverride === true`; `scripts/ppt/mark-stats-overrides.ts` (dry run default, `--apply`, backup); `StatListField` icon select, source hint, "Use platform values", at most 5 rows | `2026-10-09-ppt-phase2-change-plan.md` T14; dependency map T14.P and T14.Q | See the spec's file lists. `chapter-action.ts` is shared with T13: **T13 commits its capability change first** (about 17:00); T14.P rebases on it. `StatListField.tsx` and `stat-icons.ts`: if A-ICON merged, T14 uses it and does not recreate it | `central-stats.test.ts`, `stat-icons.test.mjs`, `deck-stats/__tests__/route.test.ts` (Chapter Admin 403, Super Admin PUT with 6 rows 400), `StatListField.test.tsx`. T8's `StatusList` is not built; use a local Saved or Failed line (the N04 "Saved" line exists from !391) | **P complete on the trunk. Q is a stretch**; if it is not done, P alone is a valid, additive trunk state | SB-3 from about 18:30. Review: Sol read |
| **B-M0** | **Phase 3 M0, P3-00 tools:** `ppt-service/scripts/deck_diff.py`, `ppt-service/geometry_checks.py` (a production module, pure functions that never raise), `ppt-service/tests/deck_geometry.py`, `ppt-service/tests/test_deck_tools.py`. **Lowest priority** | `2026-10-09-ppt-phase3-change-plan.md` section 5 "P3-00" | New files only; no overlap with Track A | `test_deck_tools.py`: identical builds exit 0; a box moved 0.2 in exits 1 and names the slide; boxes 0.05 in apart fail `assert_min_gap`, 0.10 in pass; a box in a keep-out zone fails `assert_clear_of`; `gaps_below` returns a finding instead of raising | Tools and tests on the trunk (Linux Docker pytest). **Not done Saturday:** the staging SQL table and the three baseline decks (they need production reads by the owner and Khushi). A baseline already exists: `artifacts\ppt-friday-20261009\baseline\main.pptx` (256 slides, LT20) | SB-1 from about 18:00. Review: Sol read |
| **B-M1** | **Phase 3 M1, first step only: J01 MR-A** (schema and live resolver, switched off). Three new tables (`MasterLayoutRevision`, `LayoutMigrationBatch`, `LayoutMigrationItem`); the per-chapter switch `Chapter.settings.liveLayouts`; the resolver reads the live layout when the switch is on and pushes `LAYOUT_LINK_BROKEN` for a missing link; writers stop writing the snapshot for live chapters; archiving a used layout returns 409. **Lowest priority; starts only if the rest is branch-done by 19:30; otherwise Sunday** | `2026-10-09-ppt-phase3-change-plan.md` J01 "MR-A" | `prisma/schema.prisma`, new migration `...slide_master_live_links` (DOWN drops the three tables), `src/lib/ppt/chapter-layout-injection.ts:177` (`resolveChapterSlideLayouts`; **keep** the `withOriginalLayouts` call at `:196`), the three callers (`auto-generate/route.ts`, `generate-bundle/route.ts`, `preview-slide/[slideKey]/route.ts`), `src/app/api/master-layout/[id]/route.ts`, `slide-definitions/[slideId]/route.ts` and `clone/route.ts`, `src/lib/seedRoleDefaults.ts` | The spec's tests: `chapter-layout-injection-live.test.ts`, the broken-link warning, `archive-in-use.test.ts`. The Theme A byte-identical test stays green. With the switch off the old order is unchanged | **MR-A only.** MR-B (migration engine), MR-C, MR-D are not started | SB-1 or SB-3 if a slot frees. Review: **Astra ultra** (schema and resolver) |

**T13 self-assignment limits (default proposal, decision D7).** The reviews flagged that giving the Showrunner a capability to assign roles lets a Showrunner raise their own powers. Facts in code: capabilities are derived from the holder's designation slug (`chapter-action.ts:292-296`: `showrunner` gives meeting-build edit, `president` gives the President actions), and the VP designation is a default profile approver (`src/lib/authorization/profile-review-policy.ts`: default approvers `vp`, optional `showrunner`). So:

| Limit | Rule | Test |
|---|---|---|
| G1 | **No self-change.** An actor with `assignments.manage` but without `roles.manage` cannot add, remove or change a designation held by their own member id, by any route (designations POST and DELETE, role-holder save, slide-link role pick) | Showrunner assigns self VP: 403. Showrunner removes own Showrunner: 403 |
| G2 | **Reserved designations are admin-only.** Assigning or removing `president` and `showrunner` (and any slug the code reads as privileged) needs `roles.manage`. `vp` and other roles stay allowed, as the owner said | Showrunner assigns `president` to another member: 403. Assigns `vp`: 200 and stamped |
| G3 | **Role definitions.** The slug and active flag of a role definition are not editable with `assignments.manage`; a new role cannot take a reserved slug | Showrunner renames a role's slug to `president`: 403 |
| G4 | **Trace.** Every designation change by a non-admin writes the existing `updatedBy` stamp and one structured log line (actor, target, role, before, after) | Log line asserted in the test |
| G5 | Chapter scope and revocation unchanged: a wrong-chapter call is 403, an old session loses the capability when the designation is removed (live policy, per `chapter-action.ts` header comment) | Existing pattern |

The default is restrictive (prevent first, alert second): T13 is built with **G1 to G5** and the owner (D7) may relax any of them later. G2 keeps the owner's earlier answer intact for `vp` and every other role. Each limit is a test that fails if the limit is removed.

---

## 7. Lanes, merge order and the Saturday timeline

### 7.1 Lanes and concurrency

Maximum 3 Sol edit workers and 2 read-only workers at once (5 total). `ORC` is the only git writer. The planned use of the three Sol slots:

| Lane | Worker | Items in order | Files owned | Start condition | Planned window |
|---|---|---|---|---|---|
| **ORC** | Codex Astra, fresh chat | All git, MRs, merges, staging scripts, ledger, K04 tool runs, R2 pack | n/a | 07:30; builders other than the harness worker wait for G0-B | all day |
| **SB-1** | Sol 6.1 xhigh edit | N02 (morning) -> A-M09 -> python FIX tickets -> A-GUARD -> B-M0 -> (B-M1 if ahead) | N02 files (morning); then `ppt-service` files per 5.5; new M0 files | N02 at G0-B, not after 10:30. M09 after R2 | 09:30 to 11:45; 14:20 to 21:00 |
| **SB-2** | Sol 6.1 xhigh edit | A-F1 (morning, held) -> reserve for FAIL fixes -> A-L06 and node FIX tickets -> A-ICON -> A-DOC -> B-T13 | the four test files; node files per 5.5; T13 files | G0. Merge after R2 | 09:30 to 12:30; 14:20 to 21:00 |
| **SB-3** | Sol 6.1 xhigh edit | **Harness repair and `tools\make_summary.py`** (from 07:30, inside `harness\` and `tools\` only) -> reserve for FAIL fixes and for conflict contents of !393 (morning) -> B-K04UI -> B-T14.P (then Q if time). (The K04 "convert all 15" option, if D1 = 15, is the Sunday item A-K04-15 and takes this slot then) | harness and tools folders; K04-UI files; T14 files | 07:30 for the harness worker; G0-B for the reserve; 14:30 for K04-UI | 07:30 to 13:00; 14:30 to 21:00 |
| **CR-1** | Claude Haiku scouts (2, one after the other) | Check-only batch 1 on the candidate deck; photo-count map for Khushi; later status scouts | none (read-only, scratch output in `artifacts\ppt-saturday-20261010\checks\`) | G0-B | 09:30 to 12:30, then on demand |
| **CR-2** | Astra ultra read, Sol read, Claude Sonnet | Reviews: !393 (morning), R2 pack (13:00), B-T13, B-M1, B-K04UI, A-M09 | none | when an MR is ready | on demand |

The planned allocation is a default; `ORC` starts the next item in the priority order below whenever a Sol slot frees, and never exceeds 3 Sol edit workers. Priority order: (1) morning FAIL fixes, (2) A-F1, (3) A-393, (4) Track A FIX tickets that threaten the Wednesday deck, (5) A-M09, (6) K04-UI, (7) T13, (8) A-ICON, A-GUARD, A-DOC, (9) T14, (10) M0, (11) M1. At least one Sol slot stays on Track B from 14:30 so that Track B always moves.

### 7.2 Merge orders

| Track | Order |
|---|---|
| Morning (before R2) | FAIL fixes first, then N02 (its cycle must **start by 12:00** and stay outside the K04 deck span). Nothing else touches `next` |
| Track A (after R2) | 0 revert of a failed post-`F` merge (if any), 1 A-F1, 2 A-393, 3 A-N02 or first FIX ticket, 4 A-M09, 5 further FIX tickets, 6 A-ICON (if D5), 7 A-GUARD, 8 A-DOC; Sunday: A-HARNESS first |
| Track B (into the trunk only) | K04-UI, T13 (capability commit first), T14.P, M0, T14.Q, M1 MR-A. Merged into the trunk in batches at CP4 and CP5, not continuously, so that `ORC` stays free for Track A cycles |

### 7.3 Timeline 14:00 to 22:00 (checkpoints CP1 to CP6)

Capacity: one `ORC`; Track A cycles of 40 minutes (section 1.2); Track B MR pipelines add runner load (8.4).

| Time (IST) | Event | Checkpoint |
|---|---|---|
| about 14:00 | R2 live (or the 4.8 outcome). Post-release checks PC-1 to PC-4 under way (owner; Khushi inside her recorded window, D11). `next` unfrozen **only after** the production `deploy` job succeeded and PC-1 passed. `ORC` creates the trunk `build/after-wed` at 14:30 | **CP1: R2 state recorded** in `LEDGER.md` and `STATE.md`; `SUMMARY.md` regenerated |
| 14:05 at the earliest, to about 14:45 | Merge cycle 1: A-F1 (item 0 first if a revert is owed) | |
| 14:20 | Sol slots: SB-1 starts A-M09 (check result in hand), SB-2 node FIX tickets, SB-3 waits for 14:30 | |
| 14:30 | Trunk created. SB-3 starts B-K04UI | |
| 14:45 to 15:25 | Merge cycle 2: A-393 (Astra-reviewed in the morning) | |
| 15:00 | Check-only batch 2 verdicts due. `TICKETS.md` written | **CP2: Track A ticket list fixed** (new FIX tickets after 16:00 go to Sunday) |
| 14:30 to 16:00 | Owner: PC-5 production K04 conversion, **only** if the staging steps 0 to 8 and PC-4 passed **and a Khushi production window is recorded (D11)**; otherwise deferred and reported as pending | |
| 15:25 to 16:05 | Merge cycle 3: A-N02 or first FIX ticket | |
| 16:00 | `CL` status review of `STATE.md` and `LEDGER.md`: stalls, ACKs, anything blocked | **CP3: status and capacity check.** Decide whether M0 and M1 are dropped |
| 16:05 to 16:45 | Merge cycle 4: A-M09 | |
| 16:30 | SB-2 starts B-T13 (its Track A items done or parked) | |
| 16:45 to 17:25 | Merge cycle 5: FIX tickets | |
| 17:25 to 18:05 | Merge cycle 6: A-ICON (if D5 yes) | |
| 17:30 | Rebase the trunk onto `next` (checkpoint branch first). Merge B-K04UI into the trunk if ready | **CP4: Track B first batch** |
| 18:00 | SB-1 starts B-M0 | |
| 18:05 to 19:25 | Merge cycles 7 and 8: A-GUARD, A-DOC | |
| 18:30 | SB-3 starts B-T14.P | |
| 19:30 | M1 go or no-go. **Stop adding new Track A items** | **CP5: Track A closed** |
| 20:00 | Astra reviews of T13, K04-UI, T14.P (as branches reach the trunk) | |
| 21:00 | **Stop line.** No new work starts. Trunk rebased onto `next` again; the **final integrated-tree gate** (6.1) runs on every branch-done item, 21:00 to 21:45. Feature branches pushed. Items not finished are parked with `HANDOFF.md`. `ORC` writes `MONDAY-CHECKLIST.md` (Khushi starts Monday at 10:00) and the resume brief (generated from `STATE.md`) | **CP6: end of day state** |
| 21:30 | `SUMMARY.md` final for Saturday. Worker process trees stopped and Hub entries marked stopped (rule L12) | |
| 22:00 | Ledger closed; owner gets a 10-line report | |
| Sun 10:00 | Merge cycle: A-HARNESS (D12). Sun 14:00: owner's production schedule and jobs check (4.13) | |

---

## 8. Risks and stop rules

### 8.1 Blocks, limits and fallbacks

| Risk | What happened or could happen | Plan |
|---|---|---|
| Approval classifier or sandbox blocks (rule L10) | Friday: worker `git` writes, `git cherry-pick`, `git status`, the local app server, an SSH credential fetch | Workers never use git. If `ORC` is blocked, it **asks once** with the stop-rule fields and waits; it does not retry an equivalent action or a workaround. **Merge button blocked:** the owner clicks Merge in GitLab on the exact head SHA the MR shows. Production writes are always the owner's |
| No local browser E2E | The local server launch was blocked on Friday | UI proof comes from DOM tests and from Khushi on staging. No claim of "UI tested" without one of them |
| Provider usage limits | Sol runs out | Resume the same brief on a new Sol run (check `git status` in the worktree first, the orchestrator does git). If Sol is exhausted: **shed in this order**: M1, M0, T14, T13, K04-UI, A-ICON, A-GUARD, A-DOC. The morning track is never shed. `ORC` does not write application code, and Claude-side workers are read-only, so no builder fallback exists; say so to the owner |
| Builder timeouts (rule L12) | Two Friday builds hit a roughly 15.5 minute cap while writing receipts | Builders write a draft report at the 50 percent mark and finish with tests, then report within 10 minutes. `ORC` sets an explicit timeout and splits any task above 60 minutes of work into two runs with a hand-off note |
| `ORC` is the bottleneck | One chat does git for three builders, merges and the ledger | Track B merges into the trunk are batched (CP4, CP5). `ORC` writes `STATE.md` so a fresh chat can take over from it (resume brief) |
| Khushi's hours | She finished Friday at 18:32 | Her hours are asked at 09:30 (G0-K, D11, D13). The morning needs her from 10:00 until about 13:30; production checks need a **recorded** window (Saturday 14:00 to 16:00 asked, Tuesday after R2.1, Wednesday 08:00). If she leaves earlier, rows she has not checked are not PASS and the cut rule (4.8) applies. Without a recorded production window PC-4 and PC-5 are deferred and production acceptance is reported as pending. Nobody substitutes |
| K04 conversion tool has no documented DB route | The tool needs an explicit `DATABASE_URL` (`scripts/ppt/convert-clones-to-linked.ts:1,27`); Friday's report used REST snapshots | P6 asks for the route before 08:30. No route: staging rehearsal and production conversion move to Sunday. R2 is unaffected |
| F02 rewrites every schedule row at R2 | The migration clears `nextScheduledAt`; the worker queues one fetch | Before and after snapshots (4.12); the inverse **derived from the before snapshot and proved on a disposable Postgres before the push** (4.9 PG-1); worker stop and job reconciliation in the recovery steps; PC-3 compares the **set** of active members, because G50 (`src/lib/import/roster-sync.ts:17-21`) only blocks a drop below 50 percent in chapters above 5 active members and does not stop smaller losses or substitutions |
| Production deploy timing and queue contention | The R1 deploy time is unproved; the production `deploy` and staging `deploy-next` share `resource_group: bni-release` (`.gitlab-ci.yml:288,353`) | Allow 20 minutes; `next` stays frozen until the production deploy job succeeded and PC-1 passed; no staging merge cycle in between |
| Freeze not finished (Astra finding 4) | Friday's night files showed a failing F07 check and no candidate deck | 4.2A: freeze recovery with its own definition of done, Sol harness repair allowed, N02 held and dropped to Track A at 10:30; Khushi still starts at 10:00 |
| Wednesday figures stale or lock incomplete | Software release passes but the Tuesday 21:30 lock or the final deck fails | 4.13: timed receipts with owner, check and response (D13) |
| R2.1 drift | Track A adds risk to the Tuesday release | R2.1 = PASS rows only; revert before the cut (5.6) |
| Track B drift | The trunk falls behind `next` | Fixed rebase points and checkpoint branches (6.1) |
| Duplicate pipeline after a revert (rule L13) | Friday: staging served reverted code for about 6 minutes | Cancel pipelines for the pre-revert SHA, confirm health |
| Wrong host (rule L14) | A read-only call reached production | Every brief names the one staging host and the forbidden ones |
| Credentials (rule L18) | A legacy test file with embedded credentials was opened | Never open credential-like files; `grep -l` only; only `ORC` reads `.secrets` by name; owner rotates (D8) |
| Disk | The runner hit 100 percent on 6 Oct; the deploy refuses above 80 percent | Check at P7 and again at 14:00 and 18:00 |

### 8.2 Known-flaky list (the retry-once list)

| Test | Where it failed | Job | Fixed by |
|---|---|---|---|
| `ThemeTab.settings.test.tsx` "limits the rows to 10" | 5 s timeout, earlier on Friday | n/a (named in the owner brief) | A-F1 (a) |
| `ppt-service/tests/test_transcode_async.py:170` | `next` pipeline 2252 (reverted !392 by mistake) | job 9285 | A-F1 (b) |
| `SignupWizard.test.tsx` "persists a stable key before checkout..." | pipeline 2257 | job 9314 (passed on re-run 9322) | A-F1 (c) |
| `src/app/admin/vouchers/page.test.tsx` "persists selected scopes..." | pipelines 2207 and 2260 | job 9334 (passed on re-run 9338) | A-F1 (d) |

`ORC` adds any new flake with its job URL (1.2 red rule). After A-F1 merges, the list is kept only for tests that fail again.

### 8.3 Staging data hygiene and what is never done

- Staging only, `Test ` data only, removed afterwards. **Application Delete is a soft delete.** A retained sponsor count of 4 or more still shows in the club slides, so a `Test` sponsor is cleaned by first importing a Test-only workbook that lowers its count to 1, then Delete, then checking the final deck has no Test content (`FRESH-PROGRESS.md` line 33; the owner accepted retained audit rows). The staging fetch schedule stays disabled.
- The K04 staging conversion is a deliberate data change with a backup file and a rehearsed undo (4.5). The N01 fixture (deleted layout document) lives on the second test chapter and is removed after W9.
- The 9-way-tie seed script `scripts/seed-champions-9way-tie.ts` writes `RawActivityData` for **real** members of the chapter it is given. It is **not** run on Kronos. L08 is checked on real data and unit tests, or on the second test chapter if it has 9 active members (**unverified**).
- **Never:** touch production (the owner is the only one who does); push or merge to `main`; push to `next` without an MR; start the manual CI jobs; print, log or commit a secret; read a credential-like file; use agy or Gemini; run production SQL from an agent.

### 8.4 CI capacity

Measured Friday: `unit-tests` about 10.8 minutes, `build-next` about 9.7, `deploy-next` about 1.5, `next` pipeline about 12.3 minutes wall; four runner slots. A Track A cycle uses about 87 slot-minutes (two MR pipelines and one `next` pipeline). With Track B MR pipelines on top, the rule is: **at most one Track B MR pipeline while a `next` pipeline is running**, and Track A cycles keep priority. If the CI queue exceeds 10 minutes, Track B pushes wait. The production `deploy` job and `deploy-next` share one `resource_group` (`bni-release`), so on a release the staging deploy queues behind the production one: `next` stays frozen until the production deploy is done (4.9 step 6).

---

## 9. Owner decisions still open

**14 in all.** The column "Before 10:00" marks the ones the work cannot start without a real answer (the default is used only if the owner stays silent, and `ORC` says so in the chat). Answers D1 to D4 and D6 to D14 are asked between 08:30 and 09:30.

| # | Decision | Default (work starts on it) | Needed by | Before 10:00? |
|---|---|---|---|---|
| D1 | K04: convert all 15 copies or only the 9 identical ones | **9** (no code change, no look change, the six differing copies stay independent). 15 moves the whole K04 conversion to Sunday | 09:30 (confirmed after the preview report, 10:30) | **Yes** |
| D2 | Deepak: exact BNI surname, or skip | Skip | 09:30; update run by 12:30 | **Yes** |
| D3 | N02: go or no-go | Go | 09:30 | **Yes** |
| D4 | Merge authority for `ORC` on Saturday (one at a time, section 1.2) | Yes | 07:30 | **Yes** |
| D5 | Stat icon picker (A-ICON) after Khushi's W12 | Yes if she finds icons missing | When W12 is recorded | No |
| D6 | Protect `next` against direct pushes (Friday's F02 was pushed directly) | Yes | 09:30 | **Yes** |
| D7 | T13 self-assignment limits G1 to G5 (6.2) | G1 to G5 built as written; the owner may relax any of them | Before the Thursday merge | No |
| D8 | Rotate the credentials seen in a legacy test file on Friday | Yes, owner | After R2 | No |
| D9 | Verdict channel for Khushi's results (4.4) | GitLab issue "PPT Saturday checks (10 Oct)" | 09:30 | **Yes** |
| D10 | DB route for the K04 conversion tool on staging and production (P6) | None documented; staging conversion moves to Sunday | 08:30 | **Yes** |
| D11 | Khushi's real hours: today from 10:00 (default until 13:30), **a Saturday production window 14:00 to 16:00 for PC-4 and PC-5**, and Monday from 10:00 | 10:00 to 13:30 and Monday from 10:00. **No production window = PC-4 and PC-5 are deferred and production acceptance is reported as pending** | 09:30 | **Yes** |
| D12 | Does Track A continue on Sunday (A-HARNESS first, then the rest after 19:25)? | Yes, `ORC` only, merges stop at 18:00 so Monday's check has a stable tip | 21:00 Saturday | No |
| D13 | **Wednesday acceptance** (4.13): Khushi's windows on Tue 12:00 to 14:00 and Wed 08:00; the response if the Tuesday 21:30 lock fails or the final deck is wrong | Windows as written. Response: owner triggers a fetch from the app's own screen and re-checks by 23:00; no deploy after the freeze (data and regeneration only); Wednesday 08:00 the owner picks between regenerate, the last good deck, or the flagged deck | The Saturday production window is asked before 10:00 (with D11); the Tuesday and Wednesday windows and the response by Sun 18:00 | **Partly** (Saturday window) |
| D14 | **Mandatory set M and the late rule** (4.8): M = W1 to W5, F02, N01, F07, F10, member order; if no acceptable SHA exists at 13:00, R2 is pushed Monday 12:00 after Khushi's 10:00 check (default) or folded into R2.1 on Tue 12:00 | As written | 09:30 (veto or change); needed at 13:00 only if it triggers | **Yes** (confirm M) |

---

## 10. Sources and what is unverified

**Read for this plan.** The triage v3 (A.1 classification; B.1 to B.5; C.2 to C.15; D), the Friday waves sheet, Phase 1 Tasks 5, 7, 10, 11, 12, 13; Phase 2 T13 and T14; Phase 3 sections 1, 5 (P3-00, J01), 6 (J07, L09), 8 (K04); gap specs sections 4 (F02-MIN, N02-MIN), 5.4 to 5.7, 6.1, 6.2, 6.9, 6.14, 7; the dependency map (T13, T14 rows and section 3); `khushi-start-here.md`; `night-freeze\FRESH-CHAT-BRIEF.md`, `FRESH-PROGRESS.md`, `SUMMARY.md`; `artifacts\ppt-friday-20261009\k04-staging-mr-evidence.md`; `friday-lessons.md`. Code read at `gitlab/next` `753b5e4f`: `.gitlab-ci.yml` (jobs, workflow rules), `vitest.config.ts`, `vitest.shared.ts`, `src/lib/authorization/chapter-action.ts` and `profile-review-policy.ts`, the `roles.manage` call sites, `src/lib/ppt/chapter-layout-injection.ts`, `src/lib/ppt/champion-pages.mjs`, `src/lib/ppt/generators/birthdays.mjs` and `rules-based.ts`, `ppt-service/app.py`, `slide_templates.py`, `templates_weekly.py`, `templates_misc.py`, `scripts/ppt/convert-clones-to-linked.ts` and `clone-conversion-core.mjs`, the Slide Manager page and fields, `usePptGenerationJob.ts`, `git show gitlab/fix/lt-allowed-pages-normalize`. **Added in the review revision (also read at `753b5e4f`):** `scripts/ppt/clone-conversion-store.ts` (apply and rollback guards), `.gitlab-ci.yml` (`build` promote-only job, `deploy`, `deploy-next`, `rollback`, resource groups), `scripts/deploy-zero-downtime.sh` (migration, worker restart, smoke order), `docs/DEPLOYMENT.md` (rollback options, image retention), `prisma/migrations/20261009150000_meeting_day_scheduling_for_all/migration.sql`, `prisma/schema.prisma` (`BniFetchJob`, `BniFetchHistory`, `BniFetchSchedule`), `src/lib/import/roster-sync.ts` (G50), `src/components/ppt/PptDownloadHeaderButton.tsx`, `GenerateDeckPanel.tsx`, `ppt-service/templates_misc.py:195-225` (Welcome Visitors), `FRESH-PROGRESS.md` to 01:05, and Astra's review (`review-saturday-plan-astra.txt`, Agent Hub run `20261010-005314-review-saturday-plan-ce01`).

**Unverified (the Codex chat checks these in pre-flight or in the first report of the item):**

1. How a Codex process reaches the staging and production databases for the K04 tool; the content of `schedule.sql`; the existence of the other owner SQL files (`active-members.sql`, `jobs-history.sql`, `catalog-prod.sql`, `clubs-data.sql`, `saved-decks.sql`, `deepak-*.sql`; `ORC` drafts them from `prisma/schema.prisma`).
2. Whether `next` is protected against direct pushes; whether the CA test login may create LT users on staging; whether a second test chapter exists with a full slide catalog and 9 active members.
3. The R1 production deploy time (allowed 20 minutes here); the registry or health timing after a `main` push; whether this PC can read the container registry (PG-2); the exact command that stops `bni-worker` on the production VM; that `PRODUCTION_DEPLOY_ARMED` is `true`.
4. The `agentrun.py` run-timeout option name; the exact path of the reviewed acceptance harness; the Linux test image tag.
5. Line numbers quoted from the specs for `GenerateDeckPanel.tsx`, `master_layout.py`, `templates_content.py:285-338`, `rules-based.ts` club block, `templates_weekly.py:1917-1931`: they were read at older commits and are re-read in each item's first report.
6. That LT20 preset ids from 6 Oct are unchanged after the environment swap.
7. Whether the Friday freeze finished overnight. **As of about 01:05 it had not** (F07 failed at `753b5e4f`, no candidate deck, `SUMMARY.md` stale); 4.2A covers both outcomes.
8. Whether production data contains `lifetimeSponsorships` for the latest month (L09), and whether a default saved deck exists on Kronos (K01).
9. Pipelines for `build/after-wed`: by the workflow rules (`.gitlab-ci.yml:40-48`) only merge request events, `main` and `next` run, so a push to the trunk without an MR runs nothing. Read from the file, not observed.
10. Whether Kronos' production `BniFetchSchedule.isEnabled` is true (it decides whether the Sunday check expects scheduled jobs); which app screen triggers a manual fetch (used in the 4.13 responses); whether `jobs-history.sql` finds a successful `BniFetchHistory` row linked to each scheduled job.
11. Whether the registry still holds images for `F` and the fallback `FB` (the project keeps the 10 newest per service and removes older ones after 14 days, `docs/DEPLOYMENT.md:224-226`).

---

## Appendix A. Kickoff brief for the fresh Codex chat (kept in its own file)

The brief now lives in its own file so that it can be pasted by path: **`artifacts\ppt-saturday-20261010\SATURDAY-CHAT-BRIEF.md`**. It is the single source of truth and is deliberately not repeated here, so the two cannot drift. Every "Appendix A" reference in this plan means that file. The owner starts the chat with: "Read G:\Projects\GoGreen\artifacts\ppt-saturday-20261010\SATURDAY-CHAT-BRIEF.md and follow it." It carries: roles and limits (including the new rule that a Sol builder, not `ORC`, resolves merge-conflict contents); the state at 01:05 and what must not be trusted (`F` is not assumed to be `753b5e4f`); the hard rules; the merge rule (with the 12:00 last-cycle rule); the red-pipeline rule split into MR failures (never reverted) and `next` failures; the stop rule; the files to keep; steps A to G; the dates.


## Appendix B. Message for Khushi (short; the owner sends it)

```text
Khushi, today's plan (Saturday 10 Oct). Everything below is on staging: https://staging.letsdoitsmartly.com. You change nothing in production. If the owner asks you to look at a production deck, you only open it.

1. Start at 10:00. Before you start, ask the Codex chat for the staging version; it must match the frozen commit it names. Then generate the deck yourself (Chapter Admin, theme LT20, meeting Wed 14 Oct) and open it in real PowerPoint.
2. You have 13 rows (W1 to W13). For each write one line in <the channel the owner names>: PASS, FAIL or NOT-TESTABLE, what you saw, a screenshot name.
   First, in this order, because they change staging data and the Codex chat needs staging quiet afterwards: W1 copies of a slide, W5 last-minute stats (use /kronos/slide-manager?edit=slide_28_global_stats; time the whole thing), W2 fields under the photo (counts 1, 2, 3, 4, 5, 8). Restore every value you change and remove your Test copies. When all three are done write "W1, W2, W5 done, Test data removed" (target about 11:05).
   Then: W3 even champions, W4 photo size (Ahmedabad Stats slide), W6 Clubs and Recognition, W7 Green Smiley, W8 member order in Weekly and R&T, W9 the warning when a slide is left out, W12 do the stat slides 28 and 29 show icons? (yes or no for each row).
   After the Codex chat tells you the conversion and its undo test are finished (about 12:00): W11 converted copies. Then W10 skim the whole deck, and W13 one download only (only if the Codex chat says N02 is on staging, about 12:40). If time is short skip W10 first. W1 to W5 are never skipped.
3. Quiet window, about 11:05 to 12:00: the Codex chat changes staging data. Do not edit anything on staging then; work from the deck you already downloaded. The chat tells you when it is over.
4. If something is wrong, say FAIL and write what you expected. Do not fix, merge or release anything. If you did not test a row, do not tick it.
5. Please tell the owner by 09:30: how long you can work today (we need you from 10:00 to about 13:30); whether you can look at a production deck between 14:00 and 16:00 today (if you cannot, the production check waits and is reported as pending); Monday from 10:00; Tuesday 12:00 to 14:00 (after the second release); and Wednesday 08:00 (the final deck, including playing the timers and videos).
6. Monday 10:00: a second, shorter checklist for the small fixes that go in this afternoon. The Codex chat will send it.
```

## Appendix C. Read-only review brief skeletons (for `--access read` runs)

**C.1 Sign-in review of !393** (Astra ultra). Scope: `git diff gitlab/next...<rebased head>`, six files. Find only blocking problems: (1) any input to `normalizeAllowedPages` that yields a path the user did not have before or that bypasses a page gate (double slash, dot segments, an id that maps to a different page); (2) any path where `auth.ts` normalization changes the JWT in a way that widens access; (3) any place that still reads the raw stored value; (4) tests that pass for the wrong reason. Report: file:line, why it blocks, the smallest fix. No style comments.

**C.2 Adversarial review of T13** (Astra ultra). Scope: the T13 branch diff against its base. Try to break G1 to G5 (plan 6.2): a Showrunner gives self VP by each route (designations POST, role-holder save, slide-link role pick, bulk link); removes own Showrunner; assigns `president` to another member; renames a role slug to a reserved one; sends a mixed body to `role-definitions/[roleId]` (the J06 exact-body path must still work and nothing else may ride along); crosses chapters; uses an old session after the designation is removed. For each attempt state: blocked, allowed, or untested, with file:line. A single "allowed" that should be blocked is blocking.

**C.3 R2 pack review** (Astra ultra or Sol read, 13:00 to 13:15). Scope: `git log --oneline gitlab/main..<R2>`, `R2-MANIFEST.md`, the three new migrations, `f02-inverse-proof-*.txt` and the registry proof. Confirm: R2 is a fast-forward of `main`; every commit belongs to a manifest row and every row of the mandatory set M is PASS; no `FAIL`, `BLOCKED` or unchecked row is inside R2 and every `DEFERRED` row is absent; no commit appears that is not in the plan; each migration is additive except the F02 data rewrite; the DOWN notes exist; the three images for the R2 SHA exist; the F02 inverse was proved on the owner's real before snapshot (rows and column default equal the snapshot); the recovery steps in 4.9 are executable (a revert goes through `next`, never directly on `main`; the worker is stopped before the inverse runs). Report GO or NO-GO with reasons.

---

## 11. Review disposition

**Source.** Astra ultra, read-only, Agent Hub run `20261010-005314-review-saturday-plan-ce01` (605 s). It reviewed this plan, the Friday lessons and triage v3 against `gitlab/next` `753b5e4f` and returned ten findings, a table of Friday lessons that were cited more strongly than they were enforced, and seven wrong or unsupported claims. Before accepting a code claim I re-read the code with `git show gitlab/next:<path>`: the K04 apply and rollback guards, the promote-only production `build` job, the order of migration, worker restart and smoke test in the deploy script, the header Download button, the Welcome Visitors empty case, G50, and the F02 migration. Every one of them is as Astra says.

**Verdict key.** **A** = accepted as written. **A\*** = accepted, but with a different mechanism than Astra proposed (the reason is in the last column). **R** = rejected. **Nothing was rejected outright.** Two findings (5 and 10) were accepted with a different mechanism.

### 11.1 The ten findings

| # | Astra's finding (one line) | Verdict | Changed where, or why the mechanism differs |
|---|---|---|---|
| 1 | The last-merge and revert deadlines cannot meet the cut (40-minute cycles, 12:45 start, 13:35 revert, three incompatible late rules) | **A** | Last merge-cycle start is **12:00** (1.2, 4.1, 4.6, 4.11, section 0, rule L5). No revert on the critical path: a failed post-`F` merge is bypassed by choosing the last all-PASS SHA and reverted afterwards as Track A item 0; the fallback `FB` is chosen before any optional merge (P14, 4.8). One late rule replaces the three: push at 13:30 or not today (4.8, D14). Acceptance window reserved (verdict about 12:40, Khushi's recheck to 12:55) |
| 2 | K04 apply and rollback reject the scheduled walkthrough changes (report at 09:45, edits, apply at 11:00; W11 before rollback) | **A** | 4.5 rewritten around the guards, which are preserved and cited (`scripts/ppt/clone-conversion-store.ts:109,157`). Data-changing rows go first (W1, W5, W2, 4.4). A **fresh** report and row dump are taken inside an exclusive window; apply, compare, **rollback, hash check, re-apply** all happen before the behavioural row W11. The 09:45 report is demoted to a read-only preview (it cannot be consumed by apply). The W8 Test member is created before the report and removed after step 7. Production PC-5 follows the same discipline |
| 3 | Production recovery is not executable (inverse proved after release; a revert on `main` cannot deploy) | **A** | 4.9: gate **PG-1** proves `f02-inverse.sql` on a disposable Postgres **before the push**, derived from the owner's before snapshot. Recovery steps: stop the worker, list and cancel the jobs created since the push, run the inverse, then code recovery by the manual `rollback` job or by a revert merged through `next` and fast-forwarded to `main`. A revert committed on `main` is refused by the production `build` job (`.gitlab-ci.yml:194-225`, verified). `docs/DEPLOYMENT.md` "Option 3" is stale and A-DOC fixes it. The exact command that stops `bni-worker` is flagged unverified |
| 4 | Preflight assumes a frozen candidate that the artifacts do not contain | **A** | New **4.2A** with a definition of "freeze complete" and path A or B. Header, section 3 and P1 stop assuming `F = 753b5e4f`. I re-read `FRESH-PROGRESS.md`, which had advanced to 01:05: the F07 check **failed** at `753b5e4f` (preview HTTP 500) and no deck exists. G0 is split into G0-K (Khushi) and G0-B (builders); a Sol harness-repair worker is allowed before G0-B; N02 is held and dropped to Track A at 10:30; P4 is rewritten. Deployment evidence alone is never a PASS |
| 5 | "Release only PASS rows" has no consistent release-selection rule (37 commits, optional rows, first-parent, older SHA vs staging health) | **A\*** | Manifest `R2-MANIFEST.md` (P14), typed rows and states `PASS / FAIL / NOT-TESTABLE / DEFERRED / BLOCKED` (4.4), the mandatory set M, the rule and the "no acceptable SHA" case (4.8). `main..753b5e4f` is 37 commits on 13 first-parent entries, so manifest rows are per entry. **Different mechanism:** Astra wanted a fallback that also satisfies "current staging health shows that SHA". An older SHA cannot be on staging without another deploy, which would restart staging during the release and queue behind the same `resource_group`. I use the SHA's **own deploy verdict in the ledger + green pipeline + the three registry images present** instead; the images are the only hard production requirement (`.gitlab-ci.yml:194-225`) |
| 6 | Khushi's availability contradicts the 10:00 start, the production K04 window and her brief; PC-4 allows a substitute tester | **A** | Monday from **10:00** everywhere (4.4, 5.1, 5.6, 7.3, Appendix B, brief). A recorded Saturday production window is asked in D11 and D13; without it PC-4 and PC-5 are **deferred and production acceptance is reported as pending** (4.10, 8.1). PC-4: the owner generates the production deck and **Khushi only looks**; nobody substitutes (1.1, 4.10). That keeps her brief true: she changes nothing in production |
| 7 | Wednesday acceptance is not scheduled (lock, imports, final deck, R2.1 deck) | **A** | New **4.13** with timed receipts: Sunday 14:00 job and history check, Tuesday 12:00 R2.1 production check, Tuesday 21:30 lock log lines, Tuesday 22:00 jobs check, Wednesday 08:00 final retained deck with meeting date, theme, source version, data cutoff and media playback. Failure responses are decision D13. R2.1 production acceptance is explicit in 5.6 |
| 8 | Acceptance oracles contradict or are too weak (K04 15 vs zero differences; K04 9 vs one slide per role; slide count production vs staging; F07 weak) | **A** | K04 15: explicit expected-change list, and with D1 = 15 the whole conversion moves to Sunday (4.3 D1, 4.5 step 5). K04 9: mapping counts come from the report; converted copies have no mapping of their own, unconverted ones keep theirs (W11). Production: expected `slideKeys` derived from `catalog-prod.sql`, equal slide count with staging dropped as an oracle (PC-4). F07: names per tier equal an independently computed list (W6). Data and configuration snapshots recorded with every compared deck (W10, 4.5 step 3, PC-4) |
| 9 | Appendix A makes `ORC` own !393's application files and resolve conflicts, breaking the builder boundary | **A** | A Sol builder resolves conflicting file contents; `ORC` does the git and sends the diff to review (1.1, 5.2 A-393, 5.4 step 1, 5.5, 7.1 SB-3, rule L10, the brief) |
| 10 | Track B's final rebases invalidate the "branch-done" evidence | **A\*** | "Branch-done" is bound to the **final rebased tree**; a **final integrated-tree gate** reruns lint, tsc, focused tests and `test:db` after the 21:00 rebase, and a green pre-rebase MR pipeline is void as evidence (6.1, 7.3). Otherwise the label is "implemented; integration verification pending". **Different mechanism:** Astra left CI open; I did not add a CI run for the trunk, because a trunk push runs no pipeline and a Draft trunk-to-`next` MR for CI would open UX/REBUILD work against `next` before Wednesday, against the owner's hold. The local gate is the substitute. Track B stays behind Wednesday-critical Track A work (7.1) |

### 11.2 The seven wrong or unsupported claims

| Claim Astra corrected | Verdict | Changed where |
|---|---|---|
| N02 header claim is stale (the header dialog stays open and renders "Download ZIP") | **A** (verified: `PptDownloadHeaderButton.tsx:267-271`; the panel's first link calls `preventDefault` and opens a second dialog, `GenerateDeckPanel.tsx:130-132,308,438-449`) | 4.6: header file edited only if its test shows a need; the defect is the hook's auto-download and the panel's link |
| Welcome Visitors formula omits the empty case | **A** (verified: `templates_misc.py:209-213`) | 4.5 step 5: `logical slides x max(1, ceil(N / 6))` |
| Sunday 14:00 is about 24 h after R2 and the schedule query cannot prove jobs or imports | **A** | 4.12, 4.13, PC-2; new `jobs-history.sql` over `BniFetchJob` and `BniFetchHistory` |
| G50 does not protect against smaller wrong roster losses | **A** (verified: `roster-sync.ts:17-21`, threshold 50 percent, chapters above 5 active) | PC-3 compares the **set** of active members (`active-members.sql`); 8.1 |
| "Saved decks are removed Monday onwards" contradicts the UX hold | **A** | K01 row in 5.3 |
| Production timing unproved; shared `resource_group`; unfreezing `next` on push can queue-collide | **A** (verified: `.gitlab-ci.yml:288,353`) | 4.9 step 6, 8.1, 8.4. The 20-minute allowance stays flagged unverified |
| The red-pipeline rule has no pre-merge case | **A** | 1.2 table split into MR-pipeline failures (fix on branch, never revert) and `next`-pipeline failures; same split in the brief |

### 11.3 The Friday lessons that were "cited more strongly than enforced"

| Lesson | Verdict | Enforcement now |
|---|---|---|
| L1 verification before release | **A** | Manifest and typed rows (P14, 4.4, 4.8) |
| L3 preflight first | **A** | 4.2A, two-part G0 |
| L5 real capacity | **A** | 12:00 last cycle start; Khushi from 10:00 on every day |
| L6 and L16 durable harness and current summary | **A** | A-HARNESS (Sunday 10:00, `ORC` owner, 5.2); `tools\make_summary.py` built before G0-B (P14 (d), 1.3) |
| L8 owner data steps | **A** | 4.12 now lists `clubs-data.sql`, `saved-decks.sql`, `catalog-prod.sql`, `active-members.sql`, `jobs-history.sql` with times; the inverse is proved before the push |
| L10 workers edit, `ORC` does git | **A** | Conflict contents by a Sol builder (5.4) |
| L15 correct oracles | **A** | Oracle fixes in 4.4, 4.5, 4.10 |

### 11.4 Corrections I made myself while verifying

- **The Friday-night state had moved.** `FRESH-PROGRESS.md` (modified 01:05) records the F07 failure; the first draft said it ran to 00:28. Fixed in the header, section 3 and 4.2A.
- **Three new migrations, not four.** `member_waiting_for_bni` is already in `main` (`git ls-tree gitlab/main`). Fixed in section 3, `R2-PACK.md` and C.3.
- **The F02 inverse restores `useMeetingDayScheduling`, `nextScheduledAt` and the column default**, not `lastScheduledAt`: the migration does not touch it and the worker moves it after the restart. The first draft said all three.
- **Registry retention** keeps the 10 newest `$CI_COMMIT_SHORT_SHA` images per service and removes older ones after 14 days (`docs/DEPLOYMENT.md:224-226`); the fallback image check (P14 (c)) accounts for it.
- **Noted, not changed:** `docs/DEPLOYMENT.md` "Smoke test fails (auto-rollback)" also says the deploy auto-rolls back; the script only keeps the old app and PPT pair and exits 1 (`scripts/deploy-zero-downtime.sh:449-478`). It can join A-DOC if the owner wants.

### 11.5 What no code reading can settle

Live GitLab settings and runner capacity; whether the registry can be read from this PC and still holds the images; the value of `PRODUCTION_DEPLOY_ARMED`; the production deploy time; the content of `schedule.sql`; whether Kronos' production schedule is enabled; Khushi's real availability; PowerPoint output. All are flagged **unverified** where they are used and collected in section 10.
