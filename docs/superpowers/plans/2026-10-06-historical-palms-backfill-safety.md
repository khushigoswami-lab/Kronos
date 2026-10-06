# Historical PALMS backfill safety implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the approved Kronos February--April 2026 PALMS backfill deployable without changing roster state, unrelated score months, or projected scores.

**Architecture:** A dedicated chapter route creates only explicitly bounded historical PALMS jobs. The internal submit path recognizes that job type, rejects unmatched source names, prevents all roster synchronization, and recalculates only the imported month. A guarded audit route gives the operator an exhaustive, read-only snapshot before and after the future run.

**Tech Stack:** Next.js route handlers, TypeScript, Prisma, Vitest, Node.js operator scripts, PostgreSQL dump/restore.

**Spec:** User request dated 2026-10-06 and `C:/Users/Administrator/AppData/Local/Temp/1/claude/g--Projects-GoGreen/07a34333-3c54-413a-b8d3-33f049380376/scratchpad/ext/backfill/fix1.md`.

## Global Constraints

- Only the approved months `2026-02`, `2026-03`, and `2026-04` can be queued.
- The standard importer remains unchanged for normal jobs; the historical job may not create, activate, deactivate, rename, or otherwise update members.
- Historical scoring writes only the imported target month and never calls projected-score calculation.
- Audit reads must include inactive-member `MonthlyScore` rows, complete raw activity rows, import/fetch receipts, and projected rows.
- Operator scripts default to GET-only; `apply.js` requires explicit write acknowledgement and deployed audit/queue routes.
- Backups are streamed to the local PC and validate before the final file is atomically published.

## Review Focus

- A request containing any month outside the fixed three receives no job.
- A historical report with an unmatched member produces no import rows or member changes.
- A successful historical import invokes bounded score recomputation only for its persisted month and does not update projections.
- Audit includes every queued/processing job rather than one fresh active job.
- Repeating a plan cannot overwrite an existing immutable baseline or backup dump.

### Task 1: Bounded job and score contracts

**Files:**
- Create: `src/lib/bni-fetch/historical-palms-backfill.ts`
- Modify: `src/lib/scoring/calculator.ts`
- Test: `src/lib/scoring/__tests__/calculator.test.ts`

- [ ] Add failing tests for a three-month allowlist and month-only score recomputation.
- [ ] Implement the shared historical-job predicate and bounded recomputation helper.
- [ ] Run focused calculator tests and commit the contract with its callers.

### Task 2: Historical queue and import boundary

**Files:**
- Create: `src/app/api/chapters/[chapterId]/bni-fetch/historical-palms/route.ts`
- Modify: `src/app/api/internal/bni-fetch/submit/route.ts`
- Test: route and submit Vitest suites.

- [ ] Add failing route tests for authorization, exact months, queue exclusion, and historical import no-roster behavior.
- [ ] Implement the dedicated queue route and historical submit mode.
- [ ] Run focused tests and commit.

### Task 3: Read-only invariant audit and status visibility

**Files:**
- Create: `src/app/api/chapters/[chapterId]/bni-fetch/historical-palms/audit/route.ts`
- Modify: `src/app/api/chapters/[chapterId]/bni-fetch/status/route.ts`
- Test: corresponding route Vitest suites.

- [ ] Add failing tests for complete queued/processing visibility and exhaustive scoped snapshots.
- [ ] Implement read-only audit serialization.
- [ ] Run focused tests and commit.

### Task 4: Reproducible operator packet and recovery runbook

**Files:**
- Create: `scripts/historical-palms-backfill/{common,plan,apply,verify}.js`
- Create: `docs/runbooks/historical-palms-backfill.md`
- Test: Node unit tests for baseline exclusivity and script guards.

- [ ] Add failing tests for no overwrite, GET-only plan/verify, and preflight blocking.
- [ ] Implement local operator scripts and exact validated dump/restore commands.
- [ ] Run focused Node tests and complete repository gates.
