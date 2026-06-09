# PPT Round 14 — Meeting-Time Cutoff for Slip Data

> **Predecessor**: R13 shipped (with a `fix/seating-csv-always-visible` follow-up already merged). R14 is independent of R13.
> **Plan date**: 2026-05-12 (revised 2026-05-12 after `feat/worker-t1-evening-anchor` landed)
> **Scope**: 3 MRs that build on top of the just-landed T-1 evening anchor — make its hardcoded 21:30 time configurable per chapter, restrict post-cutoff fetches to SLIPS_AUDIT only, and filter PPT data by ingestion timestamp.

---

## ⚠️ Already in production (as of 2026-05-12 b99abba on gitlab/main)

A `feat/worker-t1-evening-anchor` change merged 4 hours before this revision adds:

- `T1_EVENING_ANCHOR_HOUR = 21` + `T1_EVENING_ANCHOR_MINUTE = 30` constants in `worker/src/utils/meeting-schedule.ts`
- `isAtT1EveningAnchor(now, meetingDay, timezone)` helper — returns true on T-1 day at/after 21:30 chapter-local
- Scheduler logic in `worker/src/queue/scheduler.ts` that fires a `T1_EVENING_ANCHOR` job (priority 1) once per T-1 day, covering SLIPS_AUDIT + PALMS + SPONSOR
- 8 tests in `worker/src/__tests__/meeting-schedule.test.ts` covering Kronos + a US-eastern chapter + DST + boundary minutes

**What this already gives us**: a guaranteed full fetch at 21:30 chapter-tz on T-1, so we never miss the last pre-meeting Slips Audit.

**What's still missing** (R14's job):
1. **Configurability** — the 21:30 + day-offset constants are hardcoded. Different chapters (or even Kronos itself, later) might want a different cutoff.
2. **Post-cutoff restriction** — after the anchor fires at 21:30, the regular T-1 / meeting-day cadence still runs PALMS/SPONSOR/etc. We want to restrict to SLIPS_AUDIT only between cutoff and end of meeting day.
3. **PPT data filter** — the deck still pulls whatever `RawActivityData` exists at generation time. We want `importedAt < cutoff(meetingDate)` so the deck is deterministic.

---

## ⛔ Hard Rules (read first — every MR follows them)

1. **Verify before acting.** Any ambiguity, any plan-vs-reality mismatch, any "reasonable assumption" temptation → STOP and ask. Pre-flight DB queries mandatory before writing migrations.
2. **Baseline before code change.** Capture: current week's PPT (`.pptx`), current `BniFetchSchedule` rows for Kronos, current `Chapter` table snapshot, sample `RawActivityData` rows by reportType + importedAt. Commit to `tests/fixtures/baseline/r14-<MR>-pre.*` as commit-1.
3. **No-regression on existing PPT output.** For a baseline meeting date in the past (before cutoff existed), the regenerated deck must be byte-identical to the baseline. The cutoff only affects FUTURE meetings.
4. **Schema-additive only.** Add `slipCutoffDayOffset` + `slipCutoffTimeOfDay` columns to `Chapter`. Don't remove or rename anything. Old code paths keep working with sensible defaults.
5. **Reversible migrations.** Every Prisma migration has UP + explicit DOWN SQL in a comment block.
6. **No `--no-verify`, no skipped tests, no skipped pre-commit hooks.**
7. **One MR = one branch = one worktree = one concern.**
8. **Timezone-aware.** Chapter has a `timezone` field already (Kronos = `Asia/Kolkata`). Cutoff time is in chapter local time. All comparisons must convert correctly.
9. **Final report only** at the end of each MR — what changed, baseline diff summary, test count, rollback command.

---

## Decisions Locked (reasonable defaults — user will redirect if needed)

| MR | Decision | Choice |
|----|----------|--------|
| MR-A | Storage location | Two new columns on `Chapter` table: `slipCutoffDayOffset` (Int, default `-1` = day before meeting) and `slipCutoffTimeOfDay` (String `HH:MM`, default `21:30`). Avoids new sub-table; matches existing `Chapter.meetingDay` + `Chapter.timezone` pattern. |
| MR-A | Settings UI location | New tab "Scheduling" in `/settings` (alongside Profile / BNI Automation / Chapter PPT Defaults). Avoids cramming into BNI Automation tab. |
| MR-A | Setting semantics | "Stop fetching slip data N days before meeting at HH:MM". Default: 1 day before meeting at 21:30 chapter local time. Kronos: Tuesday 21:30 IST. |
| MR-A | Cutoff time format | 24-hour `HH:MM` string. UI shows time picker with 30-min increments. |
| MR-A | Day offset range | -7 to 0 (cutoff up to a week before, never AFTER the meeting itself). 0 = same day as meeting. Default -1. |
| MR-B | Post-cutoff report types | Only `SLIPS_AUDIT` is allowed. PALMS / SPONSOR / CHAPTER_ROSTER / MEMBER_TRAINING fetches are skipped between cutoff and next meeting day end. |
| MR-B | Pre-cutoff behavior | Unchanged — existing T-1/T-2/T-3 phase logic continues |
| MR-B | Cutoff window definition | From `cutoff_time(meeting_date)` until end of meeting day (23:59:59 chapter local). During this window: SLIPS_AUDIT only. |
| MR-B | Post-meeting (after meeting day) | Returns to normal cycle (next meeting becomes the new target). |
| MR-C | PPT data filter | When generating deck for meeting date `M`, all `RawActivityData` reads filter `importedAt < cutoff_timestamp(M)`. Applies to all reportTypes including SLIPS_AUDIT. |
| MR-C | Backward compat | If chapter has no cutoff configured (legacy rows), use defaults (-1 day, 21:30 chapter local). Existing PPT generation behavior preserved. |
| MR-C | Manual override | NOT in this round. Future MR if user requests. |

---

## Context

**The problem**: BNI scraper currently pulls data continuously based on T-1/T-2/T-3 frequency phases. A member submitting a slip at 7am Wednesday (just before the meeting) would land in the deck. After the meeting starts, late submissions arrive in PALMS and could re-enter the deck if regenerated — making the deck a moving target.

**The chapter operations reality**:
- Members are expected to submit slips by T-1 evening (Kronos: Tuesday 21:30 IST)
- After cutoff, the chapter is in "slip audit" mode — verifying the prior week's data
- Late submissions go to next week's deck
- PALMS continues to update but the chapter doesn't act on it until next week's prep

**What R14 does**:
1. Make the cutoff configurable per chapter (default: T-1 day, 21:30 chapter local time)
2. Make the scraper respect it (post-cutoff: only fetch SLIPS_AUDIT)
3. Make the PPT respect it (data filter: `importedAt < cutoff`)

**Result**: deck for a given meeting date is deterministic. Regenerating after the meeting produces the same output. Late data is preserved in the DB for the NEXT week's deck.

---

## What already exists (reuse, don't rebuild)

Per audit at planning time:

- **Worker scheduler** (`worker/src/queue/scheduler.ts`) — already does T-1/T-2/T-3 phase logic via `worker/src/utils/meeting-schedule.ts`. Has hooks for per-phase frequency overrides via `BniFetchSchedule.frequencyConfig` JSON.
- **Report types** (`worker/src/browser/report-download.ts`, lines 985-1015) — 5 types already distinct: `PALMS`, `SPONSOR`, `SLIPS_AUDIT`, `CHAPTER_ROSTER`, `MEMBER_TRAINING`. `SLIPS_AUDIT` is the "audit/Draft slips" report we want post-cutoff.
- **PPT data layer** (`src/lib/ppt/rules-based-counts.ts`) — already filters by `reportType: "MONTHLY"` for scoring; SLIPS_AUDIT for weekly stats. Pattern is set. We add an `importedAt < cutoff` filter at the same query level.
- **Chapter timezone** (`prisma/schema.prisma`, Chapter model) — `timezone: string` field already exists. All time math anchors to it.
- **Meeting day** (`prisma/schema.prisma:129`) — `meetingDay: MeetingDay` enum (SUNDAY..SATURDAY) already on Chapter. Cutoff offset chains off this.
- **Settings page** (`src/app/(dashboard)/settings/page.tsx`) — tab structure already in place (Profile / BNI Automation / Chapter PPT Defaults). Add a new "Scheduling" tab.

---

## Implementation — 3 MRs (sequential)

R14 must be sequential because each MR depends on the previous: schema first, then scheduler reads new fields, then PPT data layer uses them.

### Parallel execution plan

```
MR-A (schema + UI) ──► MR-B (scheduler) ──► MR-C (PPT data filter)
```

Within each MR, dispatch parallel subagents (`superpowers:dispatching-parallel-agents`) for: schema/migration, test authoring, UI implementation, scheduler logic — split work to maximize concurrency inside one MR.

---

### MR-A: Schema + Settings UI + replace hardcoded anchor constants

**Branch**: `feat/chapter-slip-cutoff-settings`
**Goal**: Add two new fields to `Chapter`, let the chapter admin edit them via /settings, AND replace the hardcoded `T1_EVENING_ANCHOR_HOUR/MINUTE` constants with reads from these fields. After this MR, the existing T-1 anchor uses the per-chapter cutoff time.

**Pre-flight DB checks** (run before writing migration):
```sql
-- 1. Confirm Chapter table state
\d "Chapter"

-- 2. Confirm Kronos chapter row
SELECT id, name, "meetingDay", timezone
FROM "Chapter"
WHERE id = '612ceca3-d861-473f-981e-45e24f249c9b';
```

**Files**:
- NEW Prisma migration `prisma/migrations/<timestamp>_chapter_slip_cutoff/migration.sql` with both UP and DOWN SQL:
  ```sql
  -- UP
  ALTER TABLE "Chapter"
    ADD COLUMN "slipCutoffDayOffset" INTEGER NOT NULL DEFAULT -1,
    ADD COLUMN "slipCutoffTimeOfDay" TEXT NOT NULL DEFAULT '21:30';

  -- DOWN (in a comment for manual rollback):
  -- ALTER TABLE "Chapter"
  --   DROP COLUMN "slipCutoffDayOffset",
  --   DROP COLUMN "slipCutoffTimeOfDay";
  ```
- MODIFY `prisma/schema.prisma` — add the two columns to the `Chapter` model
- NEW `src/app/(dashboard)/settings/SchedulingTab.tsx` — UI to edit the cutoff fields, plus a computed preview: "Next cutoff: Tuesday 13 May 2026 at 21:30 IST"
- MODIFY `src/app/(dashboard)/settings/page.tsx` — register the new "Scheduling" tab
- NEW API endpoint `src/app/api/chapters/[chapterId]/scheduling/route.ts` — GET + PATCH for the new fields
- NEW hook `src/hooks/useChapterScheduling.ts` — React Query wrapper
- MODIFY `worker/src/utils/meeting-schedule.ts` — replace hardcoded `T1_EVENING_ANCHOR_HOUR` + `T1_EVENING_ANCHOR_MINUTE` constants with per-chapter reads. The signature of `isAtT1EveningAnchor()` becomes `(now, chapter)` where chapter carries `meetingDay + timezone + slipCutoffDayOffset + slipCutoffTimeOfDay`. The "T-1 day at 21:30" semantic stays as the default when fields are null/default, so existing test fixtures pass unchanged.
- MODIFY `worker/src/queue/scheduler.ts` — the existing call to `isAtT1EveningAnchor()` switches to the new signature; reads the new fields from chapter data already in scope
- UPDATE `worker/src/__tests__/meeting-schedule.test.ts` — existing 8 tests must continue passing with default cutoff values. ADD tests for: custom dayOffset = -2 (cutoff 2 days before), custom timeOfDay = '18:00', combined custom values for a non-Kronos chapter.

**Validation rules** (server-side, in the PATCH handler):
- `slipCutoffDayOffset`: integer, range `-7` to `0` inclusive
- `slipCutoffTimeOfDay`: matches `/^([01]\d|2[0-3]):[0-5]\d$/` (24-hour HH:MM)
- If invalid: return 400 with `{errors: [{field, message}]}`, no DB write

**UI layout** (Scheduling tab):
```
┌──────────────────────────────────────────────────────────────────┐
│ Slip Data Cutoff                                                  │
│                                                                    │
│ Stop fetching new slip data:                                       │
│ ┌──────────────────┐  before meeting at  ┌──────────────────┐    │
│ │  1 day        ▼ │                      │ 21:30         ▼ │    │
│ └──────────────────┘                      └──────────────────┘    │
│                                                                    │
│ Meeting day: Wednesday · Timezone: Asia/Kolkata                   │
│ Next cutoff: Tuesday 19 May 2026 at 21:30 IST                     │
│                                                                    │
│ After cutoff, only Slip Audit reports are pulled until next meeting│
│ ends. PPT decks for this meeting use data ingested before cutoff. │
│                                                                    │
│                                              [ Save changes ]      │
└──────────────────────────────────────────────────────────────────┘
```

**Verification**:
1. Migration applies cleanly on local DB
2. DOWN SQL reverses cleanly
3. /settings shows new Scheduling tab; saving persists; reload shows saved values
4. Validation: try `slipCutoffDayOffset = 1` → 400; try `slipCutoffTimeOfDay = "25:00"` → 400
5. Existing PPT generation unaffected (data filter is added in MR-C, not here)
6. Kronos defaults: dayOffset = -1, timeOfDay = "21:30"

**Rollback**: Run the DOWN SQL, then `git revert <merge-sha>`.

---

### MR-B: Restrict to SLIPS_AUDIT after cutoff

**Branch**: `feat/scheduler-post-cutoff-restrict`
**Goal**: After the existing T1_EVENING_ANCHOR fires at cutoff time, restrict subsequent fetches to `SLIPS_AUDIT` only until end of meeting day. PALMS / SPONSOR / CHAPTER_ROSTER / MEMBER_TRAINING are skipped in this window.

**Pre-flight**:
- Confirm MR-A merged (new Chapter columns exist, `isAtT1EveningAnchor` reads from them).
- Re-read the current `worker/src/queue/scheduler.ts` `evaluateMeetingDaySchedule()` to see how the existing T-1 cadence schedules jobs (the anchor was added on top of it).
- Confirm there's a way to differentiate fetches by report type at scheduling time (the anchor sets `jobType=T1_EVENING_ANCHOR` per the commit message — verify whether regular jobs have a `jobType` that distinguishes report types).

**Relationship to the existing T1_EVENING_ANCHOR**:
- The anchor stays. It's the GUARANTEED full fetch (SLIPS_AUDIT + PALMS + SPONSOR) at cutoff time.
- MR-B's restriction kicks in AFTER the anchor fires — for the rest of the window until meeting-day end, only SLIPS_AUDIT is allowed.
- Result: one final full pull at 21:30 (anchor), then up to ~36 hours of SLIPS_AUDIT-only polling until next meeting day ends.

**Files**:
- NEW `worker/src/utils/cutoff-window.ts` — pure function: `isInCutoffWindow(now: Date, chapter: ChapterScheduleInfo): boolean`. Returns true from `cutoff_time(meetingDate)` until end of meeting day (chapter local). Wraps the same date math as `isAtT1EveningAnchor` but with a wider window (anchor = single point in time, cutoff window = a window).
- MODIFY `worker/src/queue/scheduler.ts` — in `evaluateMeetingDaySchedule()`, after the anchor check, when `isInCutoffWindow()` is true: filter the regular cadence so only SLIPS_AUDIT report-type jobs are scheduled. Skip PALMS, SPONSOR, CHAPTER_ROSTER, MEMBER_TRAINING.
- MODIFY `worker/src/queue/poller.ts` — server-side safety: even if a job is queued before cutoff and polled inside the window, only run it if it's SLIPS_AUDIT. Belt + suspenders for race conditions around the cutoff minute.
- ADD `worker/tests/cutoff-window.test.ts` — unit tests covering:
  - Kronos (Wednesday meeting, Tuesday 21:30 cutoff, IST timezone)
  - Edge: meeting at 09:00, cutoff at 23:30 the day before
  - DST transitions (relevant for non-Asia/Kolkata chapters; IST has no DST)
  - Day offset 0 (cutoff on meeting day itself, before meeting time)
  - Day offset -7 (cutoff a week before)
- ADD `worker/tests/scheduler-cutoff-integration.test.ts` — assert that during cutoff window, only SLIPS_AUDIT jobs are emitted; assert pre-cutoff behavior unchanged

**Window semantics**:
- Cutoff start: `meeting_date + slipCutoffDayOffset days, at slipCutoffTimeOfDay` (chapter timezone)
- Cutoff end: `meeting_date 23:59:59` (chapter timezone) — end of meeting day
- During window: SLIPS_AUDIT only
- Outside window: all reportTypes per existing phase logic

**Verification**:
1. Local clock set to Wednesday 8:00 AM IST → not in window (post-meeting) → normal cycle
2. Local clock set to Tuesday 21:35 IST → IN window → only SLIPS_AUDIT scheduled
3. Local clock set to Tuesday 21:25 IST → not in window (just before) → normal T-1 cycle
4. Local clock set to Wednesday 14:00 IST → IN window (meeting day post-meeting) → SLIPS_AUDIT only
5. Local clock set to Thursday 00:01 IST → OUT of window → next cycle begins for following Wednesday
6. Baseline diff: pre-MR worker behavior preserved for all test fixtures NOT in a cutoff window

**Rollback**: `git revert <merge-sha>`. No DB migrations.

---

### MR-C: PPT data layer respects cutoff

**Branch**: `feat/ppt-data-cutoff-filter`
**Goal**: When generating a PPT for meeting date `M`, all `RawActivityData` queries add the filter `importedAt < cutoff_timestamp(M, chapter)`. Makes the deck deterministic.

**Pre-flight**:
- Confirm `RawActivityData` has an `importedAt` column (`\d "RawActivityData"`)
- Confirm current PPT generation reads `RawActivityData` at the locations listed in audit (`src/lib/ppt/rules-based-counts.ts` lines 104-186; `src/lib/ppt/rules-based.ts` lines 48-75)
- Generate baseline `.pptx` for a recent meeting

**Files**:
- NEW `src/lib/ppt/cutoff-timestamp.ts` — pure function: `computeCutoffTimestamp(meetingDate: Date, chapter: { meetingDay, timezone, slipCutoffDayOffset, slipCutoffTimeOfDay }): Date`. Mirrors the worker's `cutoff-window.ts` logic.
- MODIFY `src/lib/ppt/rules-based-counts.ts` — every `prisma.rawActivityData.findMany/findFirst/count` call adds `importedAt: { lt: cutoffTimestamp }` to the where clause. Pass cutoff via the function signature.
- MODIFY `src/lib/ppt/rules-based.ts` — similar audit + add cutoff filter
- MODIFY `src/app/api/ppt/auto-generate/route.ts` — at the entry, compute cutoff once and pass through to downstream loaders
- ADD `src/lib/ppt/__tests__/cutoff-timestamp.test.ts` — unit tests mirroring the worker tests (same edge cases)
- ADD `src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts` — integration: insert RawActivityData rows with various importedAt, run loader for a target meeting date, assert only pre-cutoff rows return

**Backward compat**:
- If chapter has no cutoff configured (legacy row, pre-MR-A): use the same defaults as MR-A (`dayOffset=-1, timeOfDay="21:30"`). This means R14's behavior kicks in immediately for ALL chapters once MR-A migrates them. No legacy "no cutoff" mode.
- For PAST meetings (before MR-A migration ran): the cutoff filter is still applied retroactively. This may change historical deck output. Acceptable because: (a) the user has confirmed this is the desired behavior going forward, (b) past decks are not regenerated in normal flow.

**Verification**:
1. Generate deck for current week's meeting → byte-identical to baseline IF baseline was generated after cutoff has already passed (no late data in baseline)
2. Generate deck for a future meeting → uses only data with `importedAt < cutoff`
3. Insert a synthetic RawActivityData row with `importedAt` AFTER cutoff → regenerate → row not reflected in deck
4. Delete the synthetic row → regenerate → output matches step 1
5. All R12 + R13 PPT regression baselines still pass
6. Performance: query plan doesn't regress (verify with `EXPLAIN ANALYZE` on a representative query before and after)

**Rollback**: `git revert <merge-sha>`. No DB migrations.

---

## Pre-commit Gate (every MR)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

Plus for MR-B (worker):
```bash
cd worker && npm test
```

Plus visual diff against baseline pptx (MR-C):
```bash
diff <(unzip -p tests/fixtures/baseline/r14-C-pre.pptx 'ppt/slides/*.xml') \
     <(unzip -p tests/fixtures/baseline/r14-C-post.pptx 'ppt/slides/*.xml')
```

---

## Required Skill Stack (every MR)

```
superpowers:using-superpowers
superpowers:executing-plans
superpowers:using-git-worktrees
superpowers:subagent-driven-development
superpowers:dispatching-parallel-agents
superpowers:test-driven-development
superpowers:systematic-debugging
superpowers:verification-before-completion
superpowers:requesting-code-review
superpowers:finishing-a-development-branch
simplify
```

### Additional for MR-A (UI tab)

```
frontend-design:frontend-design
ui-ux-pro-max
```

---

## Cross-cutting regression checks (every MR)

- PPT auto-generate still produces byte-identical decks for unchanged-input meeting dates (every MR captures + diffs baseline)
- Worker scheduler doesn't queue jobs at unexpected times (MR-B: verify timing against test fixtures)
- /settings page tabs all still load (MR-A)
- R12 + R13 work unaffected (R14 touches different files entirely)

---

## Post-merge cleanup

1. After all 3 MRs ship: archive this plan to `docs/plans/archive/2026-05/2026-05-12-ppt-round14-meeting-time-cutoff.md`
2. Update `MEMORY.md` + `project_pending_features.md`:
   > "R14 shipped: Chapter has `slipCutoffDayOffset` (default -1) + `slipCutoffTimeOfDay` (default 21:30 chapter local). Scheduler restricts to SLIPS_AUDIT inside the cutoff window. PPT data layer filters `RawActivityData.importedAt < cutoff(meetingDate)`. Kronos cutoff: Tuesday 21:30 IST."
3. Monitor first 2 weekly cycles for unexpected behavior; tune defaults if needed

---

## Fresh-Chat Execution Prompts

### Common autonomy directive (every MR)

> **Decisions locked**: §Decisions Locked at the top of this plan is final. Do NOT re-ask about anything covered there.
>
> **No assumptions** for anything NOT in §Decisions Locked: call AskUserQuestion. Routine implementation choices — pick sensibly.
>
> **No regressions**: follow §Hard Rules + §Regression Protection — capture baseline before code change, diff after, attach diffs to MR.
>
> Send ONE final report at end. Do not bypass tests, lint, or pre-commit hooks. Do not skip git hooks (`--no-verify` is forbidden).

### Common skill stack (every MR)

```
superpowers:using-superpowers, superpowers:executing-plans, superpowers:using-git-worktrees, superpowers:subagent-driven-development, superpowers:dispatching-parallel-agents, superpowers:test-driven-development, superpowers:systematic-debugging, superpowers:verification-before-completion, superpowers:requesting-code-review, superpowers:finishing-a-development-branch, simplify
```

UI MR (A only) appends:
```
, frontend-design:frontend-design, ui-ux-pro-max
```

---

### MR-A prompt (schema + settings UI + worker constants → fields)

> Execute MR-A from plan `docs/plans/2026-05-12-ppt-round14-meeting-time-cutoff.md`. Branch `feat/chapter-slip-cutoff-settings` at `.worktrees/r14-cutoff-settings/`.
>
> **Context**: `feat/worker-t1-evening-anchor` already merged to gitlab/main (commits `7a4b237`, `b99abba`) and adds hardcoded `T1_EVENING_ANCHOR_HOUR=21`, `T1_EVENING_ANCHOR_MINUTE=30` in `worker/src/utils/meeting-schedule.ts`. THIS MR replaces those constants with per-chapter reads while preserving the same default behavior. Read the §"Already in production" block in the plan first.
>
> **Pre-flight**:
> 1. `docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c '\d "Chapter"'` — confirm `Chapter` table state
> 2. Confirm Kronos chapter has `meetingDay=WEDNESDAY`, `timezone=Asia/Kolkata`
> 3. Read `worker/src/utils/meeting-schedule.ts` `isAtT1EveningAnchor()` and the constants in current `gitlab/main` to understand exactly what's being replaced
> 4. Read `worker/src/__tests__/meeting-schedule.test.ts` — the 8 anchor tests must keep passing with default cutoff values
>
> **Files**:
> - NEW Prisma migration: add `slipCutoffDayOffset` (Int, default -1) + `slipCutoffTimeOfDay` (String, default '21:30') to `Chapter` with explicit DOWN SQL in a comment block
> - MODIFY `prisma/schema.prisma`
> - NEW `src/app/(dashboard)/settings/SchedulingTab.tsx` — UI with time picker (30-min increments) + computed preview "Next cutoff: <day> <date> at <time> <tz>"
> - MODIFY `src/app/(dashboard)/settings/page.tsx` — register the Scheduling tab
> - NEW `src/app/api/chapters/[chapterId]/scheduling/route.ts` — GET + PATCH with validation
> - NEW `src/hooks/useChapterScheduling.ts`
> - MODIFY `worker/src/utils/meeting-schedule.ts` — replace the hardcoded constants. New `isAtT1EveningAnchor(now, chapter)` signature where chapter carries `{meetingDay, timezone, slipCutoffDayOffset, slipCutoffTimeOfDay}`. Default (legacy) behavior is preserved when fields hold the migration defaults.
> - MODIFY `worker/src/queue/scheduler.ts` — update the existing anchor callsite to the new signature; chapter data already in scope
> - UPDATE `worker/src/__tests__/meeting-schedule.test.ts` — existing 8 tests must keep passing. ADD tests for: custom `dayOffset=-2`, custom `timeOfDay='18:00'`, both customized for a non-Kronos chapter
>
> **Validation**: `slipCutoffDayOffset` range -7 to 0; `slipCutoffTimeOfDay` matches `/^([01]\d|2[0-3]):[0-5]\d$/`. 400 on invalid, no DB write.
>
> **Skills**: superpowers:using-superpowers, superpowers:executing-plans, superpowers:using-git-worktrees, superpowers:subagent-driven-development, superpowers:dispatching-parallel-agents, superpowers:test-driven-development, superpowers:systematic-debugging, superpowers:verification-before-completion, superpowers:requesting-code-review, superpowers:finishing-a-development-branch, simplify, frontend-design:frontend-design, ui-ux-pro-max
>
> **Regression Protection**: capture baseline pptx pre-change. Verify regen byte-identical (this MR doesn't change generation). Verify migration UP + DOWN on local DB. **Critical**: existing 8 anchor tests in `worker/src/__tests__/meeting-schedule.test.ts` MUST pass without modification — they encode the 21:30 default behavior. If they break, the field-default migration is wrong.
>
> **Parallelism**: dispatch parallel subagents for: (1) migration + schema, (2) API route + validation tests, (3) Settings UI tab + hook + tests, (4) worker constants → fields refactor + new tests. Subagent #4 must be aware of #1 (needs the new schema).
>
> Pre-commit gate: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build && (cd worker && npm test)`. Autonomy: as common directive.

### MR-B prompt (post-cutoff SLIPS_AUDIT-only restriction)

> Execute MR-B from plan `docs/plans/2026-05-12-ppt-round14-meeting-time-cutoff.md`. **Run AFTER MR-A merges.** Branch `feat/scheduler-post-cutoff-restrict` at `.worktrees/r14-post-cutoff/`.
>
> **Context**: the existing T1_EVENING_ANCHOR (added in `feat/worker-t1-evening-anchor`) already fires a guaranteed full fetch (SLIPS_AUDIT + PALMS + SPONSOR) at cutoff time. THIS MR adds the complementary restriction: AFTER the anchor fires, until end of meeting day, only SLIPS_AUDIT-typed fetches are allowed in the regular cadence. Read §"Already in production" + §MR-B in the plan before coding.
>
> **Pre-flight**:
> 1. Confirm MR-A merged — Chapter columns exist + `isAtT1EveningAnchor` reads from them
> 2. Read `worker/src/queue/scheduler.ts` `evaluateMeetingDaySchedule()` — locate where the regular T-1 cadence schedules jobs
> 3. Verify how regular jobs differentiate report types at scheduling time (the anchor sets `jobType=T1_EVENING_ANCHOR`; what do regular jobs set?). If report type isn't visible at schedule time, this needs to be made visible before the restriction can be applied
> 4. Read `worker/src/browser/report-download.ts` lines 985-1015 to understand how the 5 report types map to scheduled jobs
>
> **Files**:
> - NEW `worker/src/utils/cutoff-window.ts` — pure function `isInCutoffWindow(now: Date, chapter: ChapterScheduleInfo): boolean`. Returns true from cutoff time until end of meeting day (chapter local). Reuses the same date math as `isAtT1EveningAnchor()` from MR-A; consider extracting shared helpers.
> - MODIFY `worker/src/queue/scheduler.ts` — inside `evaluateMeetingDaySchedule()`, AFTER the anchor check: when `isInCutoffWindow(now, chapter)` is true, filter the regular cadence to schedule SLIPS_AUDIT report-type only. The anchor's own job stays unchanged.
> - MODIFY `worker/src/queue/poller.ts` — server-side guard: when polling inside the cutoff window, only run jobs whose report-type is SLIPS_AUDIT or jobType=T1_EVENING_ANCHOR. Skip others with a log line.
> - NEW `worker/src/__tests__/cutoff-window.test.ts` — unit tests for the window helper
> - NEW `worker/src/__tests__/scheduler-cutoff-restrict.test.ts` — integration tests: (a) at cutoff-time + 1 hour on T-1, only SLIPS_AUDIT scheduled; (b) at cutoff-time - 1 hour, all report types still scheduled per existing T-1 cadence; (c) on meeting day morning, still SLIPS_AUDIT only; (d) after meeting day end, next cycle resumes
>
> **Window semantics** (locked): start = cutoff time as computed by MR-A's logic; end = `meetingDate 23:59:59` (chapter timezone). Inside window: only SLIPS_AUDIT + the one-shot T1_EVENING_ANCHOR job.
>
> **Tests must cover**: Kronos (Wed meeting, Tue 21:30 IST cutoff); chapter with `dayOffset=0` (cutoff same day as meeting); chapter with non-IST timezone (verify DST safety); minute-boundary cases (21:29 vs 21:30 vs 21:31); race condition (job queued at 21:29 polled at 21:31 — poller must skip non-SLIPS_AUDIT).
>
> **Skills**: superpowers:using-superpowers, superpowers:executing-plans, superpowers:using-git-worktrees, superpowers:subagent-driven-development, superpowers:dispatching-parallel-agents, superpowers:test-driven-development, superpowers:systematic-debugging, superpowers:verification-before-completion, superpowers:requesting-code-review, superpowers:finishing-a-development-branch, simplify
>
> **Regression Protection**: capture baseline behavior of worker scheduler for several test fixtures (clock at various times). Post-change, identical fixtures OUTSIDE the cutoff window must produce identical scheduling decisions — verify with snapshot tests of `evaluateMeetingDaySchedule` output. Only INSIDE-window cases should differ.
>
> **Parallelism**: dispatch parallel subagents for: (1) `cutoff-window.ts` + unit tests, (2) scheduler restriction patch + integration tests, (3) poller guard + race-condition tests, (4) regression baseline capture.
>
> Pre-commit gate: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build && (cd worker && npm test)`. Autonomy: as common directive.

### MR-C prompt (PPT data filter)

> Execute MR-C from plan `docs/plans/2026-05-12-ppt-round14-meeting-time-cutoff.md`. **Run AFTER MR-A merges** (MR-B not strictly required first, but logically should land in order). Branch `feat/ppt-data-cutoff-filter` at `.worktrees/r14-ppt-cutoff/`.
>
> **Pre-flight**: confirm `RawActivityData` has `importedAt` column. Audit all `prisma.rawActivityData.*` callsites — grep for them. Capture baseline pptx for current week + 1 past meeting.
>
> **Files**: NEW `src/lib/ppt/cutoff-timestamp.ts` (mirror worker's `cutoff-window.ts` math); MODIFY `src/lib/ppt/rules-based-counts.ts` (add `importedAt: { lt: cutoff }` to every RawActivityData query); MODIFY `src/lib/ppt/rules-based.ts` (same audit); MODIFY `src/app/api/ppt/auto-generate/route.ts` (compute cutoff at entry, pass through). NEW `src/lib/ppt/__tests__/cutoff-timestamp.test.ts` + `rules-based-counts-cutoff.test.ts`.
>
> **Backward compat**: chapters without cutoff fields populated (shouldn't happen post-MR-A but defensive code) use defaults `dayOffset=-1, timeOfDay='21:30'`.
>
> **Skills**: superpowers:using-superpowers, superpowers:executing-plans, superpowers:using-git-worktrees, superpowers:subagent-driven-development, superpowers:dispatching-parallel-agents, superpowers:test-driven-development, superpowers:systematic-debugging, superpowers:verification-before-completion, superpowers:requesting-code-review, superpowers:finishing-a-development-branch, simplify
>
> **Regression Protection**: for a baseline meeting date where all data was already pre-cutoff (e.g., last week's meeting where all slips were submitted before T-1 21:30), regenerated deck must be byte-identical to baseline. For test: insert synthetic post-cutoff RawActivityData row, regen, confirm not in deck; delete synthetic row, regen, confirm matches baseline. Performance check: `EXPLAIN ANALYZE` on a representative query before/after — query plan must not regress.
>
> **Parallelism**: dispatch parallel subagents for: cutoff-timestamp utility + tests, rules-based-counts patch + tests, rules-based patch + tests, integration test + baseline diff.
>
> Pre-commit gate as common. Autonomy as common directive.
