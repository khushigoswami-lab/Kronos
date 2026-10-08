# Phase 1 change plan: PPT bug fixes (9 Oct 2026)

> **For the developer (Khushi), starting 10 Oct.** Work task by task. Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` if you work with an agent. Plain steps, short sentences.

**Goal:** the Wednesday deck generates every time, shows the right data, and downloads once. The first deadline is the R&T lock at 21:30 IST on Tue 13 Oct, before the Wed 14 Oct meeting.

**Scope:** the PPT and deck items of Phase 1 in `2026-10-08-delivery-roadmap.md`. The rules come from `2026-10-07-consolidated-task-list.md` and `docs/ux/workflows/W6-weekly-deck-prep.md` (sections 10 and 11).

**Code read at:** `gitlab/next` commit `1abb6598` (8 Oct 2026, 17:57 IST). Every file path and line number below is from that commit. The main checkout on the developer host is stale. Do not read code from it. Branch from a fresh `git fetch gitlab`.

**Tech stack:** Next.js 16, React 19, Prisma 5 (Postgres), the Playwright worker (`worker/`), the Python PPT service (`ppt-service/`, python-pptx). No new dependencies. Pin any version you must add.

---

## 1. Start here

### 1.1 Branch and worktree

From the repo root (git-bash, not PowerShell):

```bash
git fetch gitlab
git worktree add .worktrees/<topic-kebab> -b <type>/<topic> gitlab/next
cd .worktrees/<topic-kebab>
git remote -v        # expect only: gitlab (fetch) / gitlab (push)
npm ci               # also: npx prisma generate
```

- Branch names: `fix/<topic>`, `feat/<topic>`, `test/<topic>`. One worktree and one branch per task below.
- Clean up after the MR is merged and deployed: `git worktree remove .worktrees/<topic>` and `git branch -d <branch>`.
- Reference: `docs/AGENT_EXECUTION_GUIDE.md` sections 2 to 5.

### 1.2 Gates before every commit

| Change touches | Run |
|---|---|
| TypeScript or React | `npm run lint` and `npx tsc --noEmit` |
| Any test | also `npm run test:unit` (Vitest, this includes `worker/src/**/*.test.ts`) and `npm run test:node` (the `tests/unit/*.test.mjs` files) |
| API routes, server or client boundary | also `npm run build` |
| Prisma schema or migration | `npx prisma validate && npx prisma format` |
| Python (`ppt-service/`) | `python -m compileall ppt-service/` **and** `cd ppt-service && python -m pytest tests/<file> -q` |

Never use `--no-verify`. If a hook fails, fix the cause.

### 1.3 Where the MR goes

- Open every MR against **`next`** (`git push -u gitlab HEAD:<branch>`, then `glab mr create --target-branch next`). The older `AGENT_EXECUTION_GUIDE.md` says `main`. This plan wins. The roadmap (8 Oct) says `next`.
- A merge to `next` builds and deploys **staging** (`https://staging.letsdoitsmartly.com`, behind Cloudflare Access, a scrubbed copy of production, emails off).
- A merge from `next` to `main` deploys **production** (`bni.letsdoitsmartly.com`). That is the owner's release step. Do not push to `main`.
- When CI is green, merge your own MR into `next` (fully automated merge and deploy; no manual approval gates).
- **Release path (settled 8 Oct, environment swap Phase 4):** `main` is fast-forwarded to `next` and production deploys from `main`. To release, the owner merges a `next` → `main` MR, and production deploys automatically. Task 1 must be released this way before Tue 13 Oct, 20:00 IST.

### 1.4 Facts that differ from what you may expect

1. **Python tests do not run in CI.** `.gitlab-ci.yml` runs only `npm run test:unit` and `npm run test:node`. Run `pytest` on your machine for every `ppt-service` change. It needs `ffmpeg` for some tests. Paste the pytest result in the MR.
2. **There are no Vitest "projects".** `vitest.config.ts` has one config (jsdom). Use the file header `// @vitest-environment node` for node tests (the worker and API route tests do). Files named `*.postgres.test.ts` or `*.pg.test.ts` need an env var and a loopback Postgres fixture. They are skipped in CI. Prefer a pure unit test.
3. **Staging cannot run BNI fetches.** The swap plan scrubbed staging: schedules disabled, credentials deleted, emails off. Anything that needs a real BNI login can only be proven by tests on staging and by evidence in production.
4. **Production reads need someone with access.** This plan never touches servers. Where a step says "read production", the owner or the person with production database access runs a read-only `SELECT` and pastes the result in the MR.

### 1.5 The three-part verification (every task, all three needed for PASS)

- (a) **Technical evidence.** Test output, logs, database rows or the rendered deck. Paste into the MR.
- (b) **Real-role test.** The named role logs in on staging and does the steps. A person other than the developer where possible.
- (c) **Developer's visual walkthrough.** Open the generated deck in PowerPoint (not a viewer) and look at the listed slides.

---

## 2. Ordered checklist

Priority order is the order you were given. The "When" column adds the date pressure.

| # | Task | One line | Size | MR | When |
|---|---|---|---|---|---|
| 1 | **F02 + F01** Automation never runs on the meeting-day ramp; verify the 21:30 lock | Switch every schedule to the meeting-day ramp. Show the plan in Settings. | S-M | A | **In production before Tue 13 Oct 20:00 IST** |
| 2 | **N01** One bad slide must not stop the deck | Leave it out with a plain warning. | L | B1, B2, B3 | Start 10 Oct. B1 (!374) first. |
| 3 | **N02** One download | No auto-download. One explicit Download. | M | C | Before 14 Oct if possible |
| 4 | **N09** Wednesday-morning date default | Default to today's meeting on the meeting day. | S | D | **In production before Wed 14 Oct morning** |
| 5 | **K01** New slides missing from the deck | Find which slides are dropped and say so. | M | E | After B2 |
| 6 | **K03** "No role linked" shown wrongly | Finish and merge open MR !373. | S | F | Early (it is built) |
| 7 | **M08** Timers lost in some orders | Check first. Probably already fine. | S (check) | G | After 1-4 |
| 8 | **L04** Display Category | Check first, then fix what is missing. | S-M | H | After H01 is fixed |
| 9 | **L05** Joining year | Cannot be located. Needs one owner answer. | S | I | Blocked on owner |
| 10 | **L06** Birthdays | Check first. Code already reads the form data. | S | J | After H01 is fixed |
| 11 | **L11** Renewals boxes | Check first. Fix was written 5-6 Oct. | S (check) | K | After 1-4 |
| 12 | **L12** Total Annual Investment overlap | Render check first. | S | L | After 1-4 |
| 13 | **L15** Slide-specific fixes | One sweep of a fresh deck. | M | M | Last |
| 14 | **I02-basic** Hand-added members are not switched off | Add a protection flag. | M | N | After 1-4 |
| 15 | **H01-H04, PPT side** | No code. A gate on tasks 8 and 10. | - | - | - |

**Not in this plan (not deck code, or not on your list):** the Visitor import, F07 (sponsor import), F08 (PALMS Excel upload), the core of H01 to H04 (profile form errors, approval and reviews), G03/G04 (traffic lights), F09/F10 (Evolution and Green Smiley). The Green Smiley slide is deck output but F10 is a calculation check and was not on your list. Plan it separately.

### 2.1 What can run in parallel

Different files, so different people or agents can work at once:

- **Task 1 (worker, Prisma, Settings UI)** touches no deck file. Run it first, in parallel with anything.
- **N01-B1 (merge !374)** and **K03 (merge !373)** are already built. Rebase, run the gates, ask for review. No new code.
- **N02 (browser hooks and panels)** and **N09 (one new helper, two panels)** both edit `GenerateDeckPanel.tsx` and `PptDownloadHeaderButton.tsx`. Do them one after the other, N09 first because it is small, or in one worktree.
- **N01-B2/B3** (Python and the job status schema) can run beside tasks 8 to 14 only if they do not edit `slide_templates.py` at the same time. L11, L12, L15 may edit `templates_misc.py` and `theme.py`. N01 edits `slide_templates.py`, `full_generation.py`, `ppt_jobs/*`. These do not collide.
- **I02 (submit route and members route)** is independent of the PPT code. Run it any time after task 1.
- **L04, L06** wait for H01 (approval) because they need real approved profile data.

### 2.2 Suggested calendar

| Date | Do |
|---|---|
| Sat 10 Oct | Task 1 code and tests. Rebase !373 and !374. Ask the owner the questions in section 4. |
| Sun 11 Oct | Task 1 to staging. Task 4 (N09). Start N02. |
| Mon 12 Oct | Task 1 to production (owner's release). N02 to staging. Read the production schedule row. |
| Tue 13 Oct | **Deploy freeze from 20:00 IST until the lock finishes.** Watch the lock (task 1, section 3.1.7). |
| Wed 14 Oct | Generate the deck. Meeting. Record what failed. |
| 15 Oct on | N01 B2/B3, K01, then the checks (M08, L-items), then I02. |

---

## 3. Tasks

### Task 1: F02 + F01. Meeting-day ramp for every schedule; verify the R&T lock

**Why it matters.** The owner's rule: the deck's R&T numbers are locked by a fetch at 21:30 IST on the evening before each meeting. The owner also wants fetches to speed up as the meeting nears ("for every meeting"). The owner's production screen on 8 Oct says "Next scheduled fetch: in 5 days". That fits a schedule that makes no regular fetches until the lock. Fix it before the 13 Oct lock.

**Evidence status.** Inferred from code and the owner's screen. The production database was not read. Step 1 below is the read.

#### 3.1.1 Check before building (step 1 is the first thing you do)

1. **Someone with production read access runs this and pastes the result into the MR.** Read only.
   ```sql
   SELECT s."chapterId", c.name, s."isEnabled", s."useMeetingDayScheduling",
          s."earlyMonthCron", s."midMonthCron", s."lateMonthCron",
          s.timezone, s."lastScheduledAt", s."nextScheduledAt", s."lastSchedulingPhase"
   FROM "BniFetchSchedule" s JOIN "Chapter" c ON c.id = s."chapterId";
   ```
   Expected if the theory is right: Kronos has `useMeetingDayScheduling = false`, timezone `UTC`, and `nextScheduledAt` around Tue 13 Oct 16:00 UTC.
   **If it is already `true`:** the cause is somewhere else. Stop and tell the coordinator. Do not build 3.1.4(b).
2. Same person, F01 evidence. The lock job from 6 Oct:
   ```sql
   SELECT id, status, attempts, "scheduledFor", "startedAt", "completedAt",
          "resultData"->'rtLock' AS rt_lock
   FROM "BniFetchJob" WHERE "triggerType" = 'RT_LOCK' ORDER BY "createdAt" DESC LIMIT 3;
   ```
   Expected: one row `COMPLETED`, `rt_lock.meetingDate` = `2026-10-07`, `completedAt` about 21:34 IST on 6 Oct (16:04 UTC).
   And nothing re-imported PALMS or Slips Audit after it, until the end of 7 Oct (18:29 UTC):
   ```sql
   SELECT id, "triggerType", "reportTypes", status, "completedAt"
   FROM "BniFetchJob"
   WHERE "completedAt" BETWEEN '<lock completedAt>' AND '2026-10-07 18:30+00' ORDER BY "completedAt";
   ```
   Expected: no row whose `reportTypes` still contains `PALMS` or `SLIPS_AUDIT` and whose `resultData->'rtLockSkipped'` is empty.
3. On **staging** (a copy; schedules disabled): the same SQL against the staging database shows the copied state. This gives the dry check without a fetch. Also generate the deck for the date `2026-10-07` and read the app log. It prints `[ppt] applying slip-cutoff filter` with `source: "RT_LOCK"` and `lockJobId` when the copy holds the lock row (`auto-generate/route.ts` lines 412 to 424). That proves the deck side (T2).
4. Staging Settings → BNI Automation will show "Disabled" or "Not configured". That is expected. It cannot show the next run there.

#### 3.1.2 Root cause (code at gitlab/next)

- `worker/src/utils/meeting-schedule.ts:63-68` (`DEFAULT_FREQUENCY_CONFIG`) holds the owner's ramp: default every 12 h, T-3 every 6 h, T-2 every 4 h, T-1 every 2 h, each with 10 % jitter. `calculateNextFetchTimeAligned` (line 370) puts the default phase at 00:00 and 12:00 IST.
- `worker/src/queue/scheduler.ts:96` runs that ramp (`evaluateMeetingDaySchedule`, line 121) **only** when `schedule.useMeetingDayScheduling` is true. Otherwise it runs `evaluateCronSchedule` (line 278), the old day-of-month cron.
- `prisma/schema.prisma:410`: `useMeetingDayScheduling Boolean @default(false)`. Lines 413 to 415 hold the cron defaults (`"0 6 1-7 * *"`, `"0 6 8-24 * *"`, `"0 6,18 25-31 * *"`).
- `src/lib/bni-automation/commands.ts:73-96` (`enableSchedule`): `useMeetingDayScheduling: true` is set only in `create` (line 83). The `update` branch (lines 89 to 92) sets `isEnabled: true, nextScheduledAt: null` and leaves the flag alone. A schedule that exists (made by `disableSchedule`, line 99, whose `create` sets no flag and so gets `false`) stays on the cron path when re-enabled.
- The test fixture of the live row is cron mode: `worker/src/__tests__/helpers/fake-job-db.ts:246-274` (`kronosSchedule`, `useMeetingDayScheduling: false`, `timezone: "UTC"`).
- The cron path picks **one** cron by `now.getDate()` (host-local) and uses its next match (`scheduler.ts:294-304`, `342-344`). On 7 Oct after 06:00 the "days 1-7" cron's next match is 1 Nov. The 6 Oct fix `capAtNextCutoff` (line 111) caps that at the next R&T cutoff. It hides "1 Nov", but the schedule then makes **no regular fetch from 7 Oct until the 13 Oct cutoff**. The test `worker/src/__tests__/scheduler-rt-lock-tick.test.ts:68-77` pins that gap as correct ("next tick is next week's cutoff"). That matches the owner's screen.
- The lock itself does **not** depend on `nextScheduledAt`. `ensureRtLockJobs` (`worker/src/queue/rt-lock.ts:379`) runs on every loop and creates the RT_LOCK job inside the window. So the lock should still run on 13 Oct. F01 is verified by evidence, not changed.

#### 3.1.3 What not to do

- Do not rewrite the cron path. Keep it as a fallback this round (see 3.1.4 decision).
- Do not touch `rt-lock.ts` or the claim gate. They are tested (`rt-lock-*.test.ts`) and pinned by `docs/plans/2026-10-06-rt-lock-t1-t3-ship-gate.md`.

#### 3.1.4 Change

**(a) Re-enable switches to the ramp.** Edit `src/lib/bni-automation/commands.ts` `enableSchedule`, `update` branch:
```ts
update: {
  isEnabled: true,
  useMeetingDayScheduling: true,
  nextScheduledAt: null,
},
```
Also set `useMeetingDayScheduling: true` in the `disableSchedule` `create` (line 99), or rely on (b)'s new column default.

**(b) Data migration and default.** New folder `prisma/migrations/20261009120000_meeting_day_scheduling_for_all/` with `migration.sql`:
```sql
-- Every schedule uses the meeting-day ramp. Clearing nextScheduledAt makes the
-- worker recalculate it on its next loop (a stuck "1 Nov" value is never re-read otherwise).
ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT true;
UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = true, "nextScheduledAt" = NULL;
```
and change `prisma/schema.prisma:410` to `@default(true)`.
Safe-migration rules (`docs/DEPLOYMENT.md`, "Safe Database Migrations"): the change is additive. It adds no NOT NULL and renames nothing. The deploy script writes `backups/pre-migrate-*.sql` first. Verify that file exists after the deploy.
**Rollback.** Before merging, record the old values in the MR (the 3.1.1 step 1 output). To undo: `UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = false WHERE "chapterId" IN (<ids that were false>);`, set the column default back to `false`, and redeploy the previous worker image. The cron path still works, so the rollback is safe.
**Timing.** Clearing `nextScheduledAt` makes the worker queue one normal fetch right after the deploy. Do not deploy production in the freeze (Tue 13 Oct 20:00 IST to the lock's completion).

**(c) Keep or remove the cron path?** Keep it this round, untouched except for the existing cap. Add a `// DEPRECATED:` comment above `evaluateCronSchedule` saying that every row now uses the ramp, the path is a fallback, and it will be removed in Phase 5. Reason: the smallest change before 13 Oct. The known gap in the cron path does not matter once no row uses it.

**(d) Settings shows the mode and the plan.**
- `src/app/api/chapters/[chapterId]/bni-fetch/status/route.ts` (the `schedule` select, lines 132 to 144, and the response at lines 183 to 190): also select `useMeetingDayScheduling` and the chapter's `meetingDay`, `timezone`, `slipCutoffDayOffset`, `slipCutoffTimeOfDay`. Return `schedule.mode` (`"MEETING_DAY_RAMP"` or `"LEGACY_CRON"`) and `schedule.upcoming`, an array of up to 3 `{ at, kind: "FETCH" | "R&T LOCK" }` (ISO strings).
- New pure helper `src/lib/bni-automation/planned-fetches.ts`: `plannedFetches(now, nextScheduledAt, chapter)`. It returns `nextScheduledAt`, then one estimated step after it (the phase interval with no jitter), and the lock time `getRtLockCycle(now, chapter).cutoffAt` (from `src/lib/bni-automation/rt-lock-time.ts`). Sort by time, remove duplicates, keep 3. Keep a small table of the four intervals (12, 6, 4, 2 hours) next to a unit test that asserts they equal the worker's `DEFAULT_FREQUENCY_CONFIG` (the existing `commands.postgres.test.ts` already imports from `worker/src`, so a test may import both).
- `src/components/bni-automation/FetchStatusCard.tsx` (lines 346 to 359) and `AutofetchStatusCard.tsx` (lines 203 to 220): below "Next scheduled fetch" show `Mode: Meeting-day ramp` and the three times in IST, with the lock labelled "R&T lock". Check which of the two cards `BniAutomationTab.tsx` renders and change that one (change both if both render). Show absolute times, for example "Tue 13 Oct, 21:30 IST (R&T lock)". Title case. Plain words. Use `formatChapterTime` (`rt-lock-time.ts:210`).
- This also gives F02's "lock status line" its place. Add one line "Last R&T lock: Wed 7 Oct meeting, locked Tue 6 Oct 21:34 IST" only if it is quick: `findEffectiveRtLock` (`src/lib/bni-automation/rt-lock.ts:89`) already returns the lock. If not quick, leave it out. It does not block the release.

#### 3.1.5 Test first

Write each test, run it, watch it fail, then fix.

1. **New** `worker/src/__tests__/scheduler-meeting-day-week.test.ts` (header `// @vitest-environment node`, copy the setup of `scheduler-rt-lock-tick.test.ts`: `fakeDb`, fake timers, `vi.spyOn(Math, "random").mockReturnValue(0.5)` so jitter is zero). Row: `kronosSchedule({ useMeetingDayScheduling: true, timezone: "Asia/Kolkata" })`. Chapter Asia/Kolkata, Wednesday, 21:30, offset -1. Meeting is Wed 14 Oct 2026. One `evaluateSchedules()` per instant; assert `nextScheduledAt`, `lastSchedulingPhase`, and the queued report types:

   | Instant (IST) | Phase | Expected `nextScheduledAt` (UTC) | Queues |
   |---|---|---|---|
   | Thu 8 Oct 10:00 | default | 2026-10-08T06:30:00.000Z (noon IST) | PALMS, SPONSOR, VISITOR, SLIPS_AUDIT |
   | Fri 9 Oct 13:00 | default | 2026-10-09T18:30:00.000Z (midnight IST) | all four |
   | Sun 11 Oct 09:00 | t_minus_3 | now + 6 h = 2026-10-11T09:30:00.000Z | all four |
   | Mon 12 Oct 09:00 | t_minus_2 | now + 4 h = 2026-10-12T07:30:00.000Z | all four |
   | Tue 13 Oct 12:00 | t_minus_1 | now + 2 h = 2026-10-13T08:30:00.000Z | all four, plus the pre-meeting profile fetch |
   | Tue 13 Oct 20:45 | t_minus_1 | capped at 2026-10-13T16:00:00.000Z (the lock) | all four |
   | Tue 13 Oct 21:30:00.5 (the lock tick) | t_minus_1 | now + 2 h = 2026-10-13T18:00:00.500Z | **nothing** (inside the window) and no RT_LOCK or anchor job created by the scheduler |
   | Wed 14 Oct 10:00 (meeting day) | t_minus_1 | now + 2 h = 2026-10-14T06:30:00.000Z | nothing |
   | Wed 14 Oct 23:00 | t_minus_1 | now + 2 h = 2026-10-14T19:30:00.000Z | nothing (window ends 23:59:59.999 IST) |
   | Thu 15 Oct 00:30 (day after) | default | 2026-10-15T06:30:00.000Z | all four again |

   Recompute any row you doubt by hand before trusting it (IST = UTC + 5:30). Fix the test, not the numbers, if they disagree with `calculateNextFetchTimeAligned`. The point is that every instant has a next run less than 13.2 hours away.
2. **Add** to `src/lib/bni-automation/__tests__/commands.test.ts`: "re-enabling an existing schedule with `useMeetingDayScheduling: false` sets it to `true` and clears `nextScheduledAt`". Follow the mocks already in that file. If the file only has mock-based tests, mock `tx.bniFetchSchedule.upsert` and assert the `update` argument.
3. **New** `tests/unit/meeting-day-scheduling-migration.test.mjs` (`npm run test:node`). Copy the pattern of `tests/unit/member-profile-marital-status-migration.test.mjs`. Assert the migration SQL contains `SET DEFAULT true` and the `UPDATE ... "useMeetingDayScheduling" = true, "nextScheduledAt" = NULL`, and that `schema.prisma` says `@default(true)`.
4. **New** `src/lib/bni-automation/__tests__/planned-fetches.test.ts` (node): Tuesday 13 Oct 20:00 IST gives next fetch, one step, and the 21:30 lock, sorted, 3 items. The interval table equals `DEFAULT_FREQUENCY_CONFIG`.
5. **Edit** `src/app/api/chapters/[chapterId]/bni-fetch/status/__tests__/route.test.ts`: the response carries `schedule.mode` and `schedule.upcoming`.
6. **Edit** `worker/src/__tests__/scheduler-rt-lock-tick.test.ts`: leave the "cron mode (live Kronos row)" tests as they are. They still describe the fallback. Add a one-line comment: "legacy path; production rows use the ramp since the 20261009120000 migration".

#### 3.1.6 Verification

- **(a) Technical evidence.**
  - All six tests pass. Paste `npm run test:unit` output.
  - **Staging, no fetch:** after the deploy to staging, read `BniFetchSchedule` on staging: `useMeetingDayScheduling = true` for every row, `nextScheduledAt` NULL. Schedules stay disabled, so the worker does nothing. The table in 3.1.5 (1) is the "dry calculation" with the staging row's values (timezone, crons, meeting day). Do not enable a schedule on staging.
  - **Production after release (owner or DB-access person, read-only):** `nextScheduledAt` for Kronos is within about 13 h of now. Repeat the SELECT 12 hours later: `lastScheduledAt` moved, and `BniFetchJob` rows with `triggerType = 'SCHEDULED'` appear about every 12 h now, then every 6, 4 and 2 h as the meeting nears.
- **(b) Real-role test.** Chapter Admin of Kronos on staging: Settings → BNI Automation shows the card without errors and the mode/plan lines when a schedule exists (use a staging chapter with a seeded disabled row; the lines show for a disabled row as "Mode: Meeting-day ramp" with no times). On **production** after release: the Chapter Admin reads "Next scheduled fetch" as "in about N hours", not days, and sees the "R&T lock" line for Tue 13 Oct 21:30 IST.
- **(c) Visual walkthrough.** Settings → BNI Automation on staging and production: the new lines fit on a phone-width window, no truncation, times in IST.
- **(d) The lock itself (F01).** Tue 13 Oct, with the owner present, production worker log. Do not deploy during this:
  - about 21:30:00 to 21:30:05 IST: `RT lock job created` (`lateMs` small),
  - within minutes: `RT lock job completed and is an effective lock`,
  - then the same two SELECTs as 3.1.1 steps 2, for `meetingDate = 2026-10-14`.
  - Record the result in the MR and in the memory file. That is F01's evidence.
  - Before 20:00 IST on Mon 12 Oct also confirm in Settings that the schedule is Enabled and the BNI credentials are Validated. The lock job is created for an enabled schedule with a credential row, but a login failure makes it fail.

**Size:** S-M. **Dependencies:** none. **MR boundary:** MR A, one MR (commands, migration, scheduler comment, status route, UI card, tests). If review is slow, split the UI card (3.1.4 d) into MR A2. The release needs only (a) and (b). **Release path (coordinator):** MR to `next`, staging, then the next `main` release on 10-11 Oct, before the freeze.

---

### Task 2: N01. One bad slide must not stop the deck

**Why it matters.** Today any error in any slide builder fails the whole deck with "Presentation generation failed." The owner decided on 8 Oct: leave the bad slide out, show a plain warning that names the slide, the reason and the report cutoff. No placeholder slide and no approval step.

**Existing work. Check these first.**
- **Open MR !374** ("guard incompatible linked layouts", 6 Oct, branch head `290837c0`). Rebase it on `gitlab/next` (it is 32 commits behind, and none of its 10 files changed on `next` since, so it should rebase cleanly). It handles **one** failure, a layout that does not fit its slide. It does not isolate other errors. Merge it as step B1. The generic fix B2 is still needed.

#### 2.1 Check before building

1. On staging, as Chapter Admin, generate the current deck. If it succeeds, the failure is not live today. The proof needs the automated test.
2. Find real failures: `GET /api/ppt/jobs/<jobId>?chapterId=<id>` for any `FAILED` job (the Showrunner page shows only "Presentation generation failed."). The `diagnosticId` in `error` finds the line `job_execution_failed` in the `ppt-service` log. Write down the exception and the slide it came from. That answers "why does it keep coming back".
3. No safe way exists to force a bad slide from the UI. Do not add a hook to production code. Prove the behaviour with the unit test and a local run.

#### 2.2 Root cause (code at gitlab/next)

- `ppt-service/slide_templates.py` `_build_full_presentation`: the loop starts at line 170. The builder call (lines 252 to 299), the linked-layout steps (260 to 279, 301 to 314) and `render_chrome` (321 to 324) have no `try/except`. One exception leaves `build_full_presentation`, `generate_full_deck` (`full_generation.py:206`) and `PptJobManager._run_job` (`ppt_jobs/manager.py:412-476`), which sets the job to `FAILED` with `RENDER_FAILED` and the fixed message "Presentation generation failed." (`_persist_failure`, line 489 onward).
- Two lines raise on purpose: `slide_templates.py:236-237` ("selected linked layout document is missing") and `253-254` ("unsupported selected layout template"). Under the decision, these also become "leave out".
- There is no field for an omitted slide. `ppt_jobs/models.py` `JobWarning` (line 189) accepts only the code `CHAMPION_PAGE_CAP_EXCEEDED`. `JobRecord` (line 255) and `JobRecord.from_dict` (line 327) check exact keys. The browser parser `src/lib/ppt/jobs/types.ts` `parsePptJobStatus` / `normalizeStatusRecord` (lines 245 to 258 region) also checks exact keys. **A new field must be added on both sides in the right order, or a job status response is rejected as "invalid".**
- `src/app/api/ppt/auto-generate/route.ts:603-606` silently drops Image/Video slides with no uploaded media from the `enabled` list (also see K01).

#### 2.3 Change (three MRs)

**B1. Merge !374.** Rebase, gates, review. No new code.

**B2. Accept the new field on the app side first (no behaviour change).**
- `src/lib/ppt/jobs/types.ts`: add `export interface PptJobOmittedSlide { slideKey: string; slideLabel: string; reason: string; effect: string; diagnosticId: string | null; }`, add optional `omittedSlides?: PptJobOmittedSlide[]` and `reportCutoff?: string | null` to `PptJobStatus`. Add both to `STATUS_KEYS`. Keep `LEGACY_STATUS_KEYS` accepting old responses: a response with neither key parses with `omittedSlides: []` and `reportCutoff: null`. A response with both parses fully. Write a strict `parseOmittedSlides` like `parseWarnings`.
- `src/hooks/usePptGenerationJob.ts`: add `omittedSlides` and `reportCutoff` to `GenerateProgress` and `progressFromJob` (lines 245 to 256) and `INITIAL_PROGRESS` (line 67).
- `src/components/ppt/GenerateDeckPanel.tsx`: under the status line (near the champion warning, lines 286 to 294) render a persistent list. Use `role="alert"`, plain text, no colour-only meaning. Example: "Left out of this deck: Success Story. Reason: its layout could not be placed. Slides in this deck: 214. Report numbers are as of Tue 13 Oct, 21:34 IST." Also show it in the Download area, so it is read right before Download (the W6 dissent). Title case slide names.
- Do the same in `PptDownloadHeaderButton.tsx` result area and `MeetingBuildPanel.tsx` "Review deck" row.
- Tests: `src/lib/ppt/jobs/types.test.ts` (find the existing parser test with `ls src/lib/ppt/jobs/`), `src/components/ppt/GenerateDeckPanel.test.tsx`.

**B3. Make the renderer and the job emit it.**
- `ppt-service/slide_templates.py`: before the loop remember `before = len(prs.slides)` inside the loop as today. Wrap lines 236 to 324 (everything from the linked checks through `render_chrome`) in `try: ... except Exception as exc:`. In the handler:
  1. log with `log.exception`, include `origin_id`, `template_name`, and a new `uuid4` `diagnostic_id`;
  2. delete any slides added since `before`: for each extra slide, `prs.slides._sldIdLst` remove the element and `prs.part.drop_rel(rId)`; a small helper `_remove_slides_from(prs, before)`;
  3. append `{slide_key: base key of origin_id, slide_label, reason, effect, diagnostic_id}` to `prs._omitted_slides`, do **not** add to `origin_keys`, and `continue`.
  Do not catch `BaseException`. Keep the existing `continue` for the empty Power Slot (lines 181 to 189).
  - `slide_label`: `full_generation.build_slides_config` has `slide_def['label']` in scope. Add `'_origin_label': slide_def.get('label')` to each `slides_config` entry (lines 176, 185, 197), read it in the handler.
  - `reason`: map known exceptions to plain text (`ValueError("linked layout template does not match runtime template")` → "Its layout does not fit this kind of slide."; missing layout; photo or file not readable `OSError`/`PIL.UnidentifiedImageError`/`KeyError`), default "The slide could not be built." Never put a raw traceback or a file path in `reason`.
  - `effect`: "Left out of the deck. Other slides are not affected."
- `ppt-service/full_generation.py`: `GenerationResult` (line 15) gets `omitted: list[dict] = field(default_factory=list)` (so the existing test that compares `GenerationResult(slides_count=3, slide_keys=[...])` still passes). `generate_full_deck` reads `getattr(presentation, "_omitted_slides", [])` (the existing test uses a fake presentation with no such attribute). If `len(presentation.slides) == 0` and omitted is not empty, raise a new `AllSlidesFailedError(ValueError)` so the job fails clearly as before.
- `ppt-service/ppt_jobs/models.py`: add `omitted_slides: list[dict] = field(default_factory=list)` and `report_cutoff: str | None = None` to `JobRecord`; validate shapes in `__post_init__`; **`from_dict` must `values.setdefault("omitted_slides", [])` and `values.setdefault("report_cutoff", None)`**, exactly like `warnings` (line 332), or every job file written before the deploy fails to load. `to_dict` writes them. `manager._run_job` (line 441) sets `record.omitted_slides = result.omitted` and `record.report_cutoff = request.payload.get("report_cutoff")` before `save`. `_clear_result_evidence` must clear `omitted_slides` (check its body in `manager.py` and `models.py`). `routes.py:_public_job` (line 24) adds `"omittedSlides"` (camelCase of each dict) and `"reportCutoff"`.
- `src/app/api/ppt/auto-generate/route.ts`: add `report_cutoff: cutoff?.toISOString() ?? null` to `meetingData` (line 625). Add `pre_omitted_slides` there too later (task 5 / K01).
- The ppt-service must deploy with, or after, the app that accepts the field. Both are in one release, but B2 merges first anyway.

#### 2.4 Test first

- **Python (local pytest, not CI).** New `ppt-service/tests/test_slide_isolation.py`:
  - `test_one_failing_builder_leaves_slide_out`: `monkeypatch` one entry of `slide_templates.TEMPLATE_MAP` to a function that adds a slide and then raises. Call `build_full_presentation` with three `title_only` configs where the middle one uses the failing template. Assert 2 slides in the result, `_origin_keys` has no entry for the bad one, `_omitted_slides` has one entry with the slide key, a plain reason, and a `diagnostic_id`, and the partial slide the builder added is gone.
  - `test_all_slides_failing_raises`: every builder raises, `generate_full_deck` raises `AllSlidesFailedError`.
  - `test_missing_linked_layout_is_omitted_not_fatal` (line 236 path).
  - In `ppt-service/tests/test_ppt_job_manager.py` and `test_ppt_job_store.py`: a job whose renderer returns `omitted=[...]` ends `READY` and the public record has `omittedSlides`. A job file written without the new keys still loads.
- **TypeScript (Vitest).** The parser test and the panel test from B2: given a READY job with one omitted slide, the panel shows its name, the reason and the cutoff, and the Download link is present. A response from an old service (no new keys) parses.

#### 2.5 Verification

- **(a)** pytest output (3 new tests plus the manager and store tests), `npm run test:unit` output, and a local run of `generate_full_deck` on a payload with one forced-bad slide. Paste the omitted entry and the slide count. After deploy, one normal deck on staging still generates (no regression): `slidesCount` equal to the count before the change.
- **(b)** Showrunner on staging (Showrunner grant): Generate. With no failures, no warning appears. For a forced warning use the K01 case (task 5: an Image slide with no image, once K01 feeds the list) as the real-world proof, since a renderer error cannot be made from the UI. The warning stays after reload (resume restores the job).
- **(c)** Developer: open the deck, confirm the left-out slide is absent, the neighbours are intact and numbered in order, and the warning text names it.

**Size:** L in total (B1 S, B2 M, B3 L). **Dependencies:** B1 none; B2 none; B3 after B2 is merged; K01 uses B2/B3. **MR boundary:** B1, B2, B3 are three MRs. **Priority:** B1 and B2 before 14 Oct if time allows. B3 may follow.

---

### Task 3: N02. One download

**Why it matters.** The deck downloads twice. Decided 8 Oct: one explicit Download button on a persistent result. No automatic download. No second download path.

#### 3.1 Check before building

On staging as Chapter Admin, open the browser Downloads list (`chrome://downloads`). On the Showrunner page press "Auto Generate PPT". Count files when the progress finishes. Expected today: **one file arrives by itself**; then "Download ZIP" (it opens the popup) and the popup button "Download PPT (ZIP)" give another. If you see only one file and no auto-download, record that and close the first half.

#### 3.2 Root cause (code at gitlab/next)

- `src/hooks/usePptGenerationJob.ts`: `submit` calls `finishTerminal(terminal, ..., true)` (line 502), and `finishTerminal` runs `startDownload(job.downloadUrl, job.filename)` (lines 262 to 269 and 440) when `autoDownload` is true. `resume` passes `false`. That is the automatic download.
- `src/components/ppt/GenerateDeckPanel.tsx:295-304`: the "Download ZIP" link has `onClick={handleOpenDownloadModal}`, which calls `e.preventDefault()` (line 119) and opens the popup. It does **not** download. The popup button "Download PPT (ZIP)" (lines 351 to 367) downloads. The popup also opens by itself after Generate (lines 154, 174).
- `src/components/ppt/PptDownloadHeaderButton.tsx:128-134`: the header dialog relies on the auto-download, then closes. It has no link of its own.
- `src/components/showrunner/MeetingBuildPanel.tsx` has its own `usePptAutoGenerate` and a "Review deck" link. The Showrunner page therefore has three hook instances (panel, build panel, header), each able to auto-download its own job. The Phase 2 work (one Generate) removes the duplicate buttons. In this task only remove the automatic download and the extra paths.
- `ppt-builder/page.tsx` (super admin) uses `pptJob.submit` and already has its own "Download ZIP" links (lines 584 and 1178). It keeps working once auto-download is off.

#### 3.3 Change

1. `usePptGenerationJob.ts`: remove the `autoDownload` argument and the `startDownload` helper. `finishTerminal` never downloads. Delete the unused function.
2. `GenerateDeckPanel.tsx`: make the "Download ZIP" link a real download: remove `onClick={handleOpenDownloadModal}`. Rename it "Download". Show the meeting date and the file name beside it (the file name carries the generation time, for example `BNI_Kronos_Meeting_2026-10-14_09-12-30.zip`) and the sentence "The ZIP contains the PPTX." Remove the "Download PPT (ZIP)" button from the popup footer and stop opening the popup after Generate (lines 154 to 158 and 173 to 175). Keep the popup only as the Slips Audit status view that "Check" opens, or leave it reachable by a small "Slips Audit status" button. Do not remove the Slips Audit information.
3. `PptDownloadHeaderButton.tsx`: after `generate` resolves, keep the dialog open and show one explicit "Download .pptx ZIP" link (`progress.downloadUrl`, `progress.filename`). Do not close the dialog on success.
4. A repeat press of Generate while a job runs must not start a second job: `isGenerating` already disables the button. Keep it.
5. The result stays after a reload because `resume` restores a READY job (the storage key `ppt-generation:<chapterId>:<meetingDate>`). Test that.

#### 3.4 Test first

- **Edit** `src/hooks/usePptGenerationJob.test.ts`: the test at line 77 ("... directly downloads READY once", `expect(click).toHaveBeenCalledOnce()` at line 112) and the one at line 189 (line 207) now assert `expect(click).not.toHaveBeenCalled()`. Rename them "does not download by itself". Watch them fail first.
- **Edit** `src/components/ppt/GenerateDeckPanel.test.tsx` (the test at line 137): after READY, exactly one element with the name "Download" exists, it is an `<a>` with the job's `href` and `download`, and clicking it does not open the dialog. There is no "Download PPT (ZIP)" button.
- **Edit** `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx`: after generate, one download link is shown and the dialog stays open.

#### 3.5 Verification

- **(a)** Test output. On staging, DevTools → Network: after READY there is no request to `/api/ppt/jobs/<id>/download` until you press Download; then exactly one.
- **(b)** Chapter Admin and Showrunner on staging: Generate. Nothing downloads by itself. Press Download once: one file. Reload the page: the result and the Download button are still there.
- **(c)** Developer: open the ZIP, the PPTX is inside. Read the label (meeting date, file name).

**Size:** M. **Dependencies:** none. Do N09 first (same files). **MR boundary:** MR C. One MR for N02 only.

---

### Task 4: N09. Wednesday-morning date default

**Why it matters.** On Wed 14 Oct, the Generate date defaults to Wed 21 Oct. The deck then uses next week's birthdays, and the R&T lock lookup uses the wrong meeting. With no lock found for the future meeting, the cutoff becomes next week's Tuesday 21:30. So a deck made on meeting day includes data fetched after the lock.

#### 4.1 Check before building

You cannot see this on staging before 14 Oct. It shows only on the meeting day. The code is certain, so the check is the test. After the fix ships, on Wed 14 Oct before 09:00 IST open the Generate panel on staging: the date must read 14 Oct.

#### 4.2 Root cause (code at gitlab/next)

- `src/components/ppt/GenerateDeckPanel.tsx:68`: `useMemo(() => toIsoDate(nextWednesday(new Date())), [])`. date-fns `nextWednesday` returns the **next** Wednesday after today, so on a Wednesday it returns +7 days. It also ignores the chapter's meeting day and uses the browser's clock and zone.
- Same at `src/components/ppt/PptDownloadHeaderButton.tsx:71`.
- `src/lib/showrunner/meeting-data.ts:142`: `nextDay(new Date(), MEETING_DAY_INDEX[...])` has the same "skips today" behaviour. It feeds the Showrunner overview card.
- The server side is already correct if given the right date: `src/app/api/ppt/auto-generate/cutoff.ts` `resolveDeckCutoff` finds the lock for the request's meeting date.
- The right rule already exists: `src/lib/bni-automation/rt-lock-time.ts` `getRtLockCycle(now, chapter)` (line 184). It returns "today if today is the meeting day in the chapter's timezone, otherwise the next one". It is pure and safe in the browser.

#### 4.3 Change

- New `src/lib/ppt/default-meeting-date.ts`:
  ```ts
  import { getRtLockCycle, type RtLockChapter } from "@/lib/bni-automation/rt-lock-time";
  /** "YYYY-MM-DD" of the meeting the deck is for: today on the meeting day, else the next one. */
  export function defaultMeetingDate(now: Date, chapter: Pick<RtLockChapter, "meetingDay" | "timezone">): string {
    return getRtLockCycle(now, chapter).meetingDate;
  }
  ```
- `GenerateDeckPanel.tsx` and `PptDownloadHeaderButton.tsx`: use `selectedChapter.meetingDay` and `selectedChapter.timezone` from `useChapterContext()` (`src/hooks/useChapters.ts` type `Chapter` has both). Fall back to `WEDNESDAY` and `Asia/Kolkata` only when the chapter is not loaded yet. Set the default when the chapter loads; do not overwrite a date the user picked.
- **Decision for the owner (one constant): when the default moves on to next week.** Recommended: at the end of the meeting day, 00:00 in the chapter's zone. This equals the end of the R&T lock window (`windowEndAt`), so the default and the lock lookup always agree. The council did not assume a noon cutoff. Write it in the MR description; if the owner wants another time, only `defaultMeetingDate` changes.
- Show the meeting beside Generate: a line "Deck for Wed 14 Oct 2026" under the date picker (`GenerateDeckPanel.tsx`, after line 201). Title case.
- `meeting-data.ts:142`: replace the `nextDay` call with the same rule so the Showrunner overview agrees. Use `getRtLockCycle(new Date(), chapter).meetingDate` (the file already loads the chapter).

#### 4.4 Test first

- New `src/lib/ppt/__tests__/default-meeting-date.test.ts` (node): Wednesday chapter, Asia/Kolkata:
  - Tue 13 Oct 2026 10:00 IST → `2026-10-14`
  - Wed 14 Oct 07:00 IST (Wednesday morning) → `2026-10-14` (fails today)
  - Wed 14 Oct 23:30 IST → `2026-10-14`
  - Thu 15 Oct 00:30 IST → `2026-10-21`
  - A UTC browser clock at Wed 14 Oct 20:00 UTC (= Thu 01:30 IST) → `2026-10-21` (the chapter zone decides, not the browser)
  - A Thursday-meeting chapter on its meeting day → that day.
- Edit `src/components/ppt/GenerateDeckPanel.test.tsx` (line 128 "defaults the date picker to next Wednesday", uses `nextWednesday`): freeze time with `vi.setSystemTime` to a Wednesday morning and assert the picker shows today. Assert the "Deck for" line.
- Edit `src/lib/showrunner/__tests__/meeting-data.test.ts` for `nextMeetingDate` on a meeting day.

#### 4.5 Verification

- **(a)** Test output for the six cases. After release, on Wed 14 Oct morning: the panel reads 14 Oct. A deck for 14 Oct logs `source: "RT_LOCK"` (app log line from `auto-generate/route.ts:413`) once the 13 Oct lock has run.
- **(b)** Chapter Admin on staging, Tue, Wed morning and Thu: the date and the "Deck for" line are right. The Showrunner overview card matches.
- **(c)** Developer: the generated Welcome slide shows 14 October 2026 (it is set from `body.meetingDate`, `route.ts:558-563`). The Birthday slide covers 15 to 21 Oct (its window starts the day after the meeting date).

**Size:** S. **Dependencies:** none. **MR boundary:** MR D (before N02 if both touch the same file). **Date pressure:** in production before Wed 14 Oct morning.

---

### Task 5: K01. New slides missing from the deck

**Why it matters.** A slide added through Add Slide should appear in the deck with the right number.

**Existing work.** The 6 Oct root cause was a saved deck (`PptSequence`). Saved decks are removed in Phase 2 (K09). In Phase 1 find which causes are live.

#### 5.1 Check before building

1. **Is any saved deck the default?** As Chapter Admin on staging, open Slide Manager. The "Saved deck" picker appears only when saved decks exist, with "(default)" on one. Or read `GET /api/chapters/<id>/ppt-sequences`. Or read-only SQL: `SELECT "chapterId", name, "isDefault", "updatedAt" FROM "PptSequence";`. Record the answer. It is also the precondition for removing saved decks in Phase 2.
2. **Add one slide of each type** in Slide Manager → Add Slide on staging: Image slide, Title only, Text + bullets, Big value, a Designation slide (with a role linked), an External PPTX, a Video. Leave the Image and Video slides **without** media on purpose. Generate. List which are in the deck (`slideKeys` of the job status) and which are not.

#### 5.2 Root causes (code at gitlab/next; which one is live is a hypothesis until 5.1)

- **(a) Saved default deck.** `src/app/api/ppt/auto-generate/route.ts:484-504`: with no `sequenceId` in the body, the chapter's default saved deck is applied. `deckAllowed` (lines 608 to 610) then disables every slide not in it. `src/lib/ppt/apply-ppt-sequence.ts:26-67` `resolveDeckSlideOrder` adds back only slides created **after** the deck was last saved and still enabled. A slide created earlier but left out, or re-enabled later, stays out. `GenerateDeckPanel.tsx:166-168` sends `sequenceId` only when saved decks exist.
- **(b) Missing media is dropped silently.** `route.ts:603-606` calls `slideHasMissingRequiredAsset` (`src/lib/ppt/slide-asset-check.mjs`). An `image_slide` with no `image` or `photo`, a `video` slide with no `video_path` (the National Anthem is exempt), or an `education_slot` with no media is set to disabled in the deck. Nothing tells the user. A newly added Image slide has no image yet. This is the most likely reason a fresh "Add Slide" is missing.
- **(c) The number is a cache.** Slide Manager positions come from `Chapter.lastDeckNumbering`, written only after a successful job (`src/lib/ppt/jobs/numbering.ts` `cacheDeckNumberingIfNewer`; read in `slide-definitions/route.ts:225-243`). A new slide shows "—" until the next Generate. This is by design (the comment in the route says so). It is not a bug unless the number is wrong after Generate.

#### 5.3 Change

1. If 5.1(1) finds a default saved deck on Kronos: in `route.ts:484-485` make `useDefaultSequence` false (a saved deck is used only when the request names one). Say so in the MR. The picker stays until Phase 2.
2. For (b): collect the slides skipped for missing media into a list while building `slideDefsForEnabled` (line 598) and put it in `meetingData` as `pre_omitted_slides: [{ slideKey, slideLabel, reason: "No image or video has been added yet.", effect: "Left out of the deck." }]`. In `ppt-service/ppt_jobs/manager.py` `_run_job`, append these to `record.omitted_slides` (depends on task 2 B3). Same list shows in Slide Manager as the existing "Needs content" badge. Do not auto-fill or add a placeholder.
3. For (c): after Generate, confirm the number matches the position in the deck. Add no code unless the check fails.

#### 5.4 Test first

- Extend `src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts` (or `route-deck-type.test.ts`): a chapter with a default sequence that does not list a pre-existing enabled slide → the slide is in `payload.enabled` as true after the change (fails today). An Image slide with no image → `payload.pre_omitted_slides` has it.
- `tests/unit/slide-asset-check.test.mjs` already covers the helper. Add nothing there.

#### 5.5 Verification

- **(a)** The job status `slideKeys` lists every added slide that has content. The omitted list names the media-less ones. Quote the 5.1 table before and after.
- **(b)** Chapter Admin on staging: add a Text + bullets slide, Generate, find it at the number Slide Manager shows after Generate. Add an Image slide with no image: it is not in the deck and the warning names it. Upload an image, Generate again: it appears.
- **(c)** Developer: open the deck, go to the position shown, check the slide.

**Size:** M. **Dependencies:** task 2 B2/B3 for the warning part. **MR boundary:** MR E.

---

### Task 6: K03. "No role linked" shown wrongly

**Why it matters.** Slide Manager says "No role linked" for custom slides (clones and added slides) that are linked. The admin then re-links for no reason.

**Existing work. Use it.** **Open MR !373** ("show linked roles for custom slides", 6 Oct, head `363d63fc`, 16 files). Its `src/app/api/ppt/slide-health/route.ts` change adds a health row for every non-archived `SlideDefinition` that is not in the static catalog, and reads links through a new `src/lib/ppt/slide-role-links.ts`. This is exactly the cause found below. None of its files changed on `next` since its base, so it should rebase cleanly. **Finish and merge it. Do not start over.**

#### 6.1 Check before building

On staging: Slide Manager, clone a Designation slide that has a role (the clone route copies the role mapping, `slide-definitions/[slideId]/clone/route.ts:127-134`). The clone shows "No role linked". Open Assignments: the role is linked to the clone. If the clone shows the role, close.

#### 6.2 Root cause (code at gitlab/next)

`src/app/api/ppt/slide-health/route.ts:76`: `SLIDE_CATALOG.map(...)` builds health rows only for the built-in catalog. A custom slide has no row, so `health?.linkedRole` is undefined (`slide-manager/page.tsx:178, 208-229`) and the page falls through to "No role linked".

#### 6.3 Change

Rebase !373 on `gitlab/next`. Run all gates, including its new tests (`slide-health/route.test.ts`, `slide-role-links.test.ts`, `slide-mapping-labels.test.ts`, `useRoleDefinitions.test.tsx`, `resolve-slide-range-display.test.mjs`). Read its diff once for the `role-definitions/route.ts` and `AddSlideDialog.tsx` changes, which are outside the K03 core. If a part is unclear, ask the author before merging. Push the rebased branch to the same MR.

#### 6.4 Test first

Already in !373: `src/app/api/ppt/slide-health/route.test.ts` (76 lines added). Confirm it fails on `gitlab/next` and passes on the branch: check out `next`, copy the test, run it, see it fail.

#### 6.5 Verification

- **(a)** Test output on the rebased branch. Slide-health API response for a cloned slide includes `linkedRole`.
- **(b)** Chapter Admin and Showrunner on staging: the clone shows the role name and member count; an unlinked custom Designation slide still shows "No role linked".
- **(c)** Developer: click the role chip; it opens Assignments on that role.

**Size:** S. **Dependencies:** none. **MR boundary:** MR F is !373 itself.

---

### Task 7: M08. Weekly and R&T keep their timers in every slide order

**Why it matters.** Each member card in Weekly and R&T must show its countdown timer, however the slides are ordered.

#### 7.1 Check before building

On staging, generate three decks for the same date: (1) the normal order, (2) after you drag the Weekly and R&T slides to other places in Slide Manager, (3) "Current slide order" in the Saved deck picker (if a picker is shown). In PowerPoint count the countdown movies in each Weekly and R&T deck slide. Or unzip and run a short python-pptx script: count `p:pic` elements that carry a video relationship on each slide whose title is a member name. Expect one per member card in all three. Record the numbers.

#### 7.2 Root cause (code at gitlab/next)

Not found. The timers are set per card, not per order: `src/lib/ppt/generators/rules-based.ts:135` (`timer: "30", show_timer: true`) and `:241` (`timer: "15", show_timer: true`). `ppt-service/templates_weekly.py:787` draws the timer when `show_timer` is true. `build_slides_config` (`full_generation.py:143-190`) copies each card's data unchanged. Nothing reads the slide order. W5 (section on M08) also found no tie. Hypotheses to test in 7.1, not confirmed:
- the timer is drawn by the layout's timer element when a layout is linked, and some orders select a different layout path (`chapter-layout-injection.ts:240-246` passes `showTimer: false` for layout documents);
- the countdown video fails and the code falls back to a static badge (`templates_weekly.py` near line 1037, `log.exception("could not render weekly countdown movie")`), which looks like a lost timer. Check the `ppt-service` log for that line.

#### 7.3 Change

None until 7.1 shows a loss. If it does, the change is where the evidence points: use the log line and the order that loses the timer.

#### 7.4 Test first (write this even if 7.1 passes; it is the regression guard)

New `ppt-service/tests/test_timers_in_every_order.py` (local pytest, needs ffmpeg): call `full_generation.generate_full_deck` with a payload that has `slide_46_weekly_presentation` (3 cards, `show_timer: True`) and `slide_66_referrals_testimonials` (3 cards, `show_timer: True`), and `slide_order` set to each of: Weekly then R&T, R&T then Weekly, and with other slides between them. Open the PPTX and assert every card slide has exactly one timer movie shape. Follow `tests/test_weekly_media_end_to_end.py` for the helpers.

#### 7.5 Verification

- **(a)** The counts from 7.1 in the MR, the pytest output.
- **(b)** Showrunner on staging reorders slides and generates; counts the timers.
- **(c)** Developer plays the Weekly and R&T slides in slideshow mode: the timer starts on slide entry and counts down.

**Size:** S (check) or M (if a defect is found). **Dependencies:** none. **MR boundary:** MR G (test only if no defect).

---

### Task 8: L04. Display Category does not show in the PPT

**Why it matters.** Members fill "Display Category" in the profile form. The deck should show it.

**Gate:** needs approved profiles. If H01 ("approving never errors") is not fixed, the form data never reaches the member's profile. This plan does not change approval.

#### 8.1 Check before building

On staging: pick a member whose approved profile has a Display Category (Profile Reviews or the member's profile). Generate a deck. Look at that member on: Weekly, R&T, a multi-member slide (for example Visitor Host Team), a single-member slide. Record where the Display Category shows and where the company shows instead.

#### 8.2 Root cause (code at gitlab/next). Partly confirmed.

- **Confirmed: the deck code does read it.** `src/lib/ppt/resolve-category-subtitle.mjs`: Display Category (`presentingCategory`) first, then the last part of `bniCategory`, then `Member.category`. It is used for Weekly and R&T (`rules-based.ts:119, 227`: `business_type`) and for member slides (`src/lib/ppt/types.ts:131-139` `memberCategoryLeaf`, used by `single_person`, `multi_person`, `side_by_side`, `presenter_card`).
- **Confirmed: which mode hides it.** In `types.ts:100-107` `COMPANY_INFO` shows the company and uses the category only when there is no company. `single_person` and `side_by_side` blank the category in the modes `MEMBER_NAME`, `COMPANY_ONLY`, `BLANK`, `ROLE_TITLE` (lines 160 to 172). `sponsor_card` shows only the subtitle (line 300 onward). The `champions_auto` branch (lines 217 to 236) sends no category.
- **Hypothesis:** the form data is not reaching `MemberProfile.presentingCategory` because approval fails (H01). Approval copies the field (`src/lib/profile-submission-normalization.ts:17` lists it).
- **Layout side:** whether a layout draws a category slot is decided by the layout (J06, Phase 3). Phase 1 does not change layouts.

#### 8.3 Change

Smallest safe: only fix what 8.1 shows. Likely candidates:
1. If the profile row is empty after approval: that is H01. Stop and report.
2. If a slide type that should show category does not (for example `champions_auto`): add `category: memberCategoryLeaf(m)` to its member objects in `types.ts` and check `ppt-service/templates_champions.py` reads `member['category']` (it does, lines 32 and 101). Leave the display-mode rules as they are. They are the admin's choice.
Do not change the order (Display Category first). Do not truncate. Title case is applied by the renderer.

#### 8.4 Test first

`tests/unit/resolve-category-subtitle.test.mjs` exists and covers the cascade. Add a case to `tests/unit/build-slide-data-member-name.test.mjs` or a new `tests/unit/build-slide-data-category.test.mjs`: for each template and the default display mode, a member with `presentingCategory = "Tax Consultant"` and `bniCategory = "A > B > C"` yields `category` = `"Tax Consultant"`. Run it; whichever template yields `""` is the defect. Write the failing case for that template.

#### 8.5 Verification

- **(a)** Test output, and the 8.1 table before and after.
- **(b)** Chapter Admin on staging: edit a test member's approved profile Display Category, regenerate; the deck changes in the right slides. (Uses the real approval, so H01 must work.)
- **(c)** Developer: open the deck, look at the listed slides: category present, no overlap, auto-sized not truncated.

**Size:** S-M. **Dependencies:** H01 fixed (owner of H01). **MR boundary:** MR H.

---

### Task 9: L05. Joining year from the joining date

**Why it matters.** The owner wants the joining year to come from the member's joining date and show on "the relevant slide".

**Could not locate in code.** No slide at gitlab/next draws a joining year or "member since". `joinDate` is read only by the drop-off report, the profile form, the import routes and the member API. The task list does not say which slide. The data exists: `MemberProfile.joinDate` (`prisma/schema.prisma:444`) and `Member.joinDate`. The profile form edits it (`ProfileForm.tsx:1439`).

#### 9.1 Check before building

Ask the owner (section 4, question 2): "Which slide should show the joining year, and in what words (for example 'Member since 2022')?" The ask is quick. No building starts before the answer.

#### 9.2 Root cause

Not applicable. It is a missing feature unless the owner names a slide that already had it in an older deck (then compare with that deck: J12 says use production and older decks as the reference).

#### 9.3 Change (once the slide is named)

Add the year to the member objects for that slide type in `src/lib/ppt/types.ts` (`buildSlideData`) as `joined_year` from `profile.joinDate ?? member.joinDate` (UTC year). Show it through an existing field if the slide has one (for example the subtitle/role line). Do not add new layout slots in Phase 1.

#### 9.4 Test first

`tests/unit/build-slide-data-joined-year.test.mjs`: a member with `profile.joinDate = 2022-04-01` yields `2022`; with no profile date, the member date; with neither, empty (no "Invalid Date").

#### 9.5 Verification

- **(a)** Test output.
- **(b)** Chapter Admin: edit a member's join date in the profile, regenerate, see the year.
- **(c)** Developer: look at the named slide; text fits, not truncated.

**Size:** S. **Dependencies:** owner answer. **MR boundary:** MR I.

---

### Task 10: L06. Birthday announcements from the form data

**Why it matters.** The Birthday slide should use the birthday and photo from the member's profile.

#### 10.1 Check before building

On staging: a member with an approved profile that has a date of birth and a photo, where the birthday falls in the window. The window is the day after the meeting date up to the next meeting day, inclusive (`src/lib/ppt/generators/birthdays.mjs:4-12, 106-116`). Generate a deck for a date that puts that birthday in the window. Look for the Birthday Announcement slide with the right name, date (`dd-Mon`) and photo.

#### 10.2 Root cause (code at gitlab/next). Partly confirmed.

- **Confirmed: it already reads the profile.** `birthdays.mjs:118-125` reads `profile.dateOfBirth` and `profile.memberPhotoUrl` for active members. The route calls it at `rules-based.ts:533`.
- **Differences from other slides:** it does not pass the photo crop fields (`photo_crop_x/y/zoom`) that member slides pass (`types.ts` `cropFields`). So a cropped photo is shown with the default centre crop.
- **The window depends on the meeting date.** With the N09 bug, a Wednesday-morning deck used next week's window. N09 fixes that.
- **Hypothesis:** if the profile has no date of birth, the slide does not appear (`return null`). That is by design; H01 (approval) gates whether the date reaches the profile.
- `nextMeetingDay` and `birthdayInWindow` use host-local date getters for the window but UTC for the date of birth. This is consistent only when the server runs in UTC or India. Note it; change nothing unless 10.1 shows an off-by-one.

#### 10.3 Change

Only if 10.1 shows a defect. Likely smallest: add the crop fields to the card object in `birthdays.mjs` by selecting `photoCropX`, `photoCropY`, `photoCropZoom` in the `profile.select` (line 122) and adding them to the card (line 135). Keep `name` exact.

#### 10.4 Test first

`tests/unit/birthday-generator.test.mjs` exists (`npm run test:node`). Add: a profile with crop values yields cards with `photo_crop_x/y/zoom`; a birthday on the meeting day itself is included; one on the meeting date's own day is excluded (window starts the next day); Feb 29 in a non-leap year is on Feb 28.

#### 10.5 Verification

- **(a)** Test output; deck check.
- **(b)** Chapter Admin on staging: set a member's date of birth through the profile approval, regenerate, see the card with the photo and `dd-Mon`.
- **(c)** Developer: open the Birthday slide: names fit, photo crop looks like the profile preview.

**Size:** S. **Dependencies:** H01 fixed, N09 merged. **MR boundary:** MR J.

---

### Task 11: L11. Renewals slide boxes

**Why it matters.** Member boxes on "Upcoming Renewals" must be sized, spaced and aligned, one frame per filled column.

#### 11.1 Check before building

On staging, make sure the Upcoming Renewals slide (`slide_71_st_renewals`) has names in 1, 2 and 3 columns (Slide Manager → Edit content). Generate. Check each case in PowerPoint: one frame per filled column, 0.3 in apart, names inside frames, long lists in two inside-frame columns.

#### 11.2 Root cause (code at gitlab/next)

A fix exists. `ppt-service/templates_misc.py` `_base_renewal_columns` (line 891): native frames, centred, minimum 0.30 in gap, names auto-sized by `_renewal_chunk_size` (line 866), two inside-frame columns above 12 names. It runs only for BASE_LAYOUT themes with data (`build_renewal_columns_slide`, lines 1036 to 1042). The legacy path (line 1043 onward) draws fixed 3.6 in frames. Tests: `ppt-service/tests/test_r6_renewal_columns.py`. The task list's "names come from data, not typed by hand" is a content question (Q03, admin data), not code.

#### 11.3 Change

None unless 11.1 shows an overlap. Close with evidence if it is clean.

#### 11.4 Test first

If 11.1 finds a defect, extend `test_r6_renewal_columns.py` with the failing case (for example 13 names in one column) before fixing.

#### 11.5 Verification

- **(a)** `pytest ppt-service/tests/test_r6_renewal_columns.py` output and the rendered slide images (PowerPoint export) for 1, 2 and 3 columns.
- **(b)** Chapter Admin (Secretary Treasurer data entry) on staging enters names; regenerate.
- **(c)** Developer: no overlaps; frames evenly spaced; text readable.

**Size:** S (check). **Dependencies:** none. **MR boundary:** MR K (only if a fix is needed).

---

### Task 12: L12. Total Annual Investment: title overlaps the table

**Why it matters.** The title must not sit on the cards.

#### 12.1 Check before building

On staging with the LT20 theme active: generate and open the slide (`slide_72_total_annual_investment`). Measure in PowerPoint: the bottom edge of the title text box against the top of the cards.

#### 12.2 Root cause (hypothesis, not confirmed)

`ppt-service/templates_misc.py:1107-1217` `build_investment_card_slide`: the title box is at top 0.15 in, 0.9 in high (`theme.py:851-870` `_add_title`), 44 pt. The cards start at 1.6 in (line 1137). With no theme chrome there is no overlap. With the LT20 header art, `theme_keepout.apply_keepout_zones` narrows the title to the free span between the two header zones (`tests/test_p11_keepout.py` defines them at x 0 to 2.588 in and 9.895 to 12.988 in). A 23-character upper-case 44 pt title is wider than that span, so it shrinks, and if it wraps to two lines the box grows into the cards. Check by measuring.

#### 12.3 Change

If 12.1 shows the overlap: push the card row down or reduce the card height so the title box bottom plus 0.1 in is above the cards. `card_top` (line 1137) and `card_height` (line 1138) are the two numbers. The 0.1 in gap is the standing rule (N05). Keep text auto-sized, never cut.

#### 12.4 Test first

New test in `ppt-service/tests/test_investment_card_headers.py` (or a new file): build the slide through `build_full_presentation` with `chapter_theme` = the LT20 theme used in `test_p11_keepout.py` (`_theme()` helper) and the title "TOTAL ANNUAL INVESTMENT". Assert `title.top + title.height + 0.1 in <= first_card.top`, and no text box overlaps another (use a simple bounding-box check).

#### 12.5 Verification

- **(a)** pytest output and the rendered slide.
- **(b)** Chapter Admin on staging generates; looks at the slide.
- **(c)** Developer: title clear of the cards by at least 0.1 in on LT20; Theme A output unchanged (the byte-identical LEGACY test `tests/test_theme_runtime.py` stays green).

**Size:** S. **Dependencies:** none. **MR boundary:** MR L (with L11 only if both are fixes in the same file).

---

### Task 13: L15. Slide-specific fixes

**Why it matters.** A list of small visual defects from the 5-6 Oct decks. Slide numbers then may not match today.

#### 13.1 Check before building (do this as one sweep)

Generate one fresh deck on staging with LT20. Open it. For each line below write "gone", "still there" or "cannot find", with the slide title and the current number:

| Item | What the code says |
|---|---|
| Slide 148, cut-off date "29 July 202" | **Probably fixed.** `ppt-service/tests/test_r5_content_speaker_rotation_date.py` says the cause was an 11-character cap in the admin date input. No 11-character cap remains in `src` (searched). The renderer shrinks long dates and never clips. Check the Speaker Rotation date in the deck. |
| Slides 42-43, number and icon overlap | Page numbers are removed in the LT20 look (J09). Probably obsolete. Slides are "New Induction" (`slide_42`, `slide_43`). |
| Slides 234 and 236, frame lines cross titles | Not located. Find the two slides in the deck first. |
| Welcome title centred | `ppt-service/tests/test_welcome_slide_layout.py` exists. Check the Welcome slide. |
| Slide 45 spacing | `slide_45_weekly_presentation_title` ("Weekly Presentation", title only). |
| Slide 142 missing value | Not located. Q02 says pictures for 142 and 237 come from the owner. It may be a content gap, not code. |
| Slide 114 width margin | Not located. |

#### 13.2 Change

Only the "still there" rows. Each becomes one commit with its own failing pytest (a bounding-box assertion as in task 12). Rows that are content (142, 237) go back to the owner (Q02, Q03).

#### 13.3 Test first

One test per fixed row in `ppt-service/tests/` next to the existing test for that template.

#### 13.4 Verification

- **(a)** The sweep table, filled in, in the MR. pytest for each fix.
- **(b)** Showrunner on staging reviews the deck against the table.
- **(c)** Developer: open each fixed slide.

**Size:** M. **Dependencies:** none. **MR boundary:** MR M, one MR per fixed slide type if more than two.

---

### Task 14: I02-basic. Hand-added members are not switched off by the BNI fetch

**Why it matters.** Deepak (seat 15) was added by hand before BNI listed him. The next fetch marks him inactive, and he drops off every slide.

#### 14.1 Check before building

On staging, find Deepak: Members list (status) and the seating page. Read-only SQL: `SELECT id, "firstName", "lastName", email, status, "bniConnectId" FROM "Member" WHERE "firstName" = 'Deepak';`. If he is ACTIVE on the copy, the fetch has not run since he was added (staging cannot fetch). Then the proof is the test.

#### 14.2 Root cause (code at gitlab/next)

Two places set every ACTIVE member that is not in the BNI report to INACTIVE:
- `src/app/api/internal/bni-fetch/submit/route.ts:553-575` (PALMS roster): when the report's chapter name matches (`rosterAuthoritative`), every ACTIVE member not in the report becomes INACTIVE. **There is no 50 % guard here.** (Observation for Phase 4 I04; do not change it here.)
- `route.ts:900-935` (Slips Audit roster): same, with the 50 % guard (`skipDeactivation`).
- Nothing marks a hand-added member. `Member` (`prisma/schema.prisma:166`) has no such field. `bniConnectId` is null for both hand-added and auto-created members, and auto-created ones get a generated email `first.last@kronos.bni` (route.ts:373). So no existing field can tell them apart safely.

#### 14.3 Change

1. **Migration** `prisma/migrations/<timestamp>_member_waiting_for_bni/migration.sql`: `ALTER TABLE "Member" ADD COLUMN "waitingForBni" BOOLEAN NOT NULL DEFAULT false;` and `schema.prisma`: `waitingForBni Boolean @default(false)`. Additive. Existing rows are unaffected. Rollback: drop the column (nothing else depends on it).
2. **Set it when a member is added by hand:** `src/app/api/chapters/[chapterId]/members/route.ts` POST (line 124 `prisma.member.create`) sets `waitingForBni: true`. The member API schema `src/lib/validations/member.ts` need not expose it.
3. **Skip them in both deactivation loops.** Extract the decision into a pure function `src/lib/import/roster-sync.ts`:
   ```ts
   export function shouldDeactivate(member: { status: string; waitingForBni: boolean }, matched: boolean): boolean {
     return member.status === "ACTIVE" && !matched && !member.waitingForBni;
   }
   ```
   Select `waitingForBni` in the two `tx.member.findMany` calls (lines 342 and 834) and use the function in both loops.
4. **Clear the flag when BNI lists them:** in both loops, when `matched` and `member.waitingForBni`, update `waitingForBni: false` (they are now linked by the existing exact-name match; `MemberMatcher` is exact-only, `fuzzyThreshold: 100` in `src/lib/import/member-matcher.ts`). No duplicate is created because the matcher finds the existing row first.
5. **Data step for Deepak** (owner approval): `UPDATE "Member" SET "waitingForBni" = true WHERE id = '<Deepak's id>';` on production, found by exact name and chapter. A person with production write access runs it, not an agent. Do the same on staging.

Not in this task (Phase 4): the "Waiting for BNI" status, the "Needs review" list, the 45-day prompt, the 50 % guard for PALMS.

#### 14.4 Test first

New `src/lib/import/__tests__/roster-sync.test.ts` (node): active, unmatched, `waitingForBni: false` → deactivate; active, unmatched, `waitingForBni: true` → keep; matched → keep. Add a case to `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts` if it already mocks `tx.member`, asserting that no `update(... INACTIVE)` is called for a waiting member (follow the file's mock style). A Postgres fixture test is optional (gated; skipped in CI).

#### 14.5 Verification

- **(a)** Test output. On staging after the migration, `waitingForBni` exists, default false. Production after the data step: Deepak true.
- **(b)** Chapter Admin on staging: add a member by hand (use a test name), confirm they appear on the Seating page and in a deck. Staging cannot run a BNI fetch, so the fetch behaviour is proven by the unit test. After release, the next real production fetch leaves Deepak ACTIVE (read-only SELECT of his status after the next fetch).
- **(c)** Developer: generate a deck, find Deepak on the Weekly slide at his seat.

**Size:** M. **Dependencies:** none (do not stack on task 1's migration; keep migrations in separate MRs and deploys). **MR boundary:** MR N.

---

### Task 15: H01 to H04, PPT side

The profile form feeds the deck: approval copies Display Category, date of birth, join date, photo, video and product photos into `MemberProfile` (`profile-submissions/[id]/route.ts`, `profile-submission-normalization.ts`), and the deck reads them (tasks 8 and 10, and M02). So H01 (approval never fails) is a gate for L04 and L06. This plan makes **no code change** for it. Whoever owns H01 must say when approval works on staging. Do not start tasks 8 and 10 verification before that.

---

## 4. Questions for the owner (ask on 10 Oct)

1. **Release path.** Settled on 8 Oct: the owner releases with a `next` → `main` MR (see section 1.3). Agree the release time for Task 1 (10 or 11 Oct).
2. **L05.** Which slide shows the joining year, and in what words?
3. **N09.** Confirm the default moves to next week at the end of the meeting day (00:00 local). One constant.
4. **I02.** Confirm Deepak (and who else) should be set to "waiting for BNI" now by a production database update, and who runs it.
5. **Production reads.** Who runs the read-only SELECTs in Task 1 on production, and when (before Sat 10 Oct evening if possible)?

## 5. Facts checked in code, and what is still a hypothesis

| Item | Status |
|---|---|
| F02 Kronos is on the legacy cron path | **Inferred** (code, fixture, owner's screen). Needs the production SELECT. |
| F02 cron path leaves 7 to 13 Oct without regular fetches | **Confirmed in code** (`scheduler.ts:342-344`, pinned by `scheduler-rt-lock-tick.test.ts:68-77`). |
| F01 lock does not depend on `nextScheduledAt` | **Confirmed in code** (`rt-lock.ts:379`, `main-loop.ts:60-72`). |
| N01 no isolation in the renderer; warning schema is single-code and strict | **Confirmed in code.** |
| N02 auto-download and the broken "Download ZIP" link | **Confirmed in code.** Confirm on staging (3.1). |
| N09 `nextWednesday` skips today | **Confirmed in code.** |
| K01 cause | Two live candidates in code (saved default deck; silent media skip). Which is live: needs 5.1. |
| K03 cause and the fix | **Confirmed** by !373's diff. |
| M08 | **No defect found in code.** Check first. |
| L04, L06 | Code already reads the form fields. Likely a data (H01) or display-mode issue. Needs 8.1 and 10.1. |
| L05 | **Could not locate.** No slide uses the join date. |
| L11 | Fix exists in code (R6b). Needs a render check. |
| L12 | Hypothesis (keep-out wrapping). Needs a measure. |
| L15 slide 148 | **Probably fixed** (R5, no 11-character cap left). Others unlocated. |
| I02 | **Confirmed in code** (two loops, no marker field). |

## 6. After each merge

- Update the matching memory entry as "verified" only after the three-part evidence is in the MR. Nothing passes on observation alone.
- Move this file to `docs/plans/archive/2026-10/` when Phase 1 exits (two consecutive Wednesday decks with zero failures).
