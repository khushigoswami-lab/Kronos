# Scoring import bug fixes — April 2026 audit follow-up

## Context

The April 2026 BNI vs app audit (run 2026-05-04) compared 85 BNI-published scores to 86 app-calculated `MonthlyScore` rows for the Kronos chapter. Findings:

- 53 / 85 members matched exactly.
- 27 members were app-low (mostly by 5pts) — a tight systematic cluster.
- 5 members had |Δ| ≥ 10. Tejas Shah −15 was investigated in detail.
- Mean Δ −1.81; mean |Δ| 2.09. App is conservative.

Root-cause investigation traced Tejas's −15 to two bugs in the BNI-fetch import path plus one latent calculator bug. Same bugs almost certainly drive the −5 cluster:

1. **Medical attendance excluded from `attendedMeetings`** in both PALMS and Slips paths. Real PALMS reading: 19P + 1A + 3M + 3S = 25/26 (96.2% → 10pts). Stored: 23/27 (85% → 0pts). Medical leave (M) is treated like Absent.
2. **`slipsDraft` is additively merged into PALMS values for every metric** even after PALMS has locked the same week. Slips Draft is meant to cover the *current* week before PALMS finalises it. On meeting-day lock, PALMS now includes the slip's meeting, but `slipsDraft` is still in `rawRowData` — so we double-count attendance, 1-2-1, refs, CEU, visitors, TYFCB.
3. **`reportType = 'MONTHLY'` filter not applied** in 4 calculator read sites. Memory note `project_scoring_reporttype_split.md` says MR !61 fixed it; current code does not. Effect on April was small (SLIPS_AUDIT data sparse) but it's the recurring bug-class flagged in memory.

For Tejas, fixes 1+2 close the entire −15 (attendance 0→10, plus referral threshold flip when the inflated denominator drops back to 26 → 25pts instead of 20pts).

## Goal

Single MR landing all three fixes plus 4 unit tests. After deploy, re-fetch PALMS for the past 6 months for Kronos, recalculate `MonthlyScore`, and re-run the audit script to confirm the −5 cluster collapses.

## Fix 1 — Count Medical as attended

**File**: [src/app/api/internal/bni-fetch/submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts)

Two one-line additions. The HTML parser already extracts `medicalCount` correctly at [src/lib/import/html-parser.ts:289-322](src/lib/import/html-parser.ts#L289-L322); only the aggregator drops it.

**1a. PALMS path, line 399-400** — add `medicalCount`:

```ts
const attendedMeetings =
  palmsRow.presentCount +
  palmsRow.lateCount +
  palmsRow.medicalCount +    // NEW
  palmsRow.substituteCount;
```

**1b. Slips path, line 813** — add `medicalCount`:

```ts
const attended =
  row.presentCount +
  row.lateCount +
  row.medicalCount +    // NEW
  row.substituteCount;
```

The slips-only create branch (line 921-940) reuses the `attended` variable from line 813, so it inherits 1b automatically.

## Fix 2 — Clear `slipsDraft` when PALMS catches up

**File**: [src/app/api/internal/bni-fetch/submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts), PALMS path, lines 421-492.

**Detection rule**: PALMS has caught up to slipsDraft when the new `palmsBase.totalMeetings` is ≥ the previous `palmsBase.totalMeetings` plus the existing `slipsDraft.totalMeetings`. When that's true, PALMS has subsumed the meeting that slipsDraft was tracking — drop slipsDraft. Otherwise keep the additive behaviour (PALMS hasn't yet locked the current week).

**Implementation**:

After line 433, also read prior `palmsBase`:

```ts
const prevPalmsBase = existingRaw.palmsBase
  ? (existingRaw.palmsBase as Record<string, number>)
  : null;
const prevTotal = prevPalmsBase?.totalMeetings ?? 0;
const slipsTotal = slipsDraft?.totalMeetings ?? 0;
const slipsCovered = totalMeetings >= prevTotal + slipsTotal;
const effectiveSlips = slipsCovered ? null : slipsDraft;
```

Replace lines 437-438:

```ts
const finalAttendanceCount = attendedMeetings + (effectiveSlips?.attendanceCount ?? 0);
const finalTotalMeetings = totalMeetings + (effectiveSlips?.totalMeetings ?? 0);
```

Replace `mergedRaw` at line 444:

```ts
const mergedRaw = slipsCovered
  ? { ...existingRaw, palmsBase, slipsDraft: null }
  : { ...existingRaw, palmsBase, slipsDraft };
```

Replace `slipsDraft?.X` with `effectiveSlips?.X` everywhere it appears in the upsert payload (lines 462-469 in `create`, lines 480-486 in `update`).

**Edge cases handled**:

- First-ever PALMS submit, no slipsDraft: prevTotal=0, slipsTotal=0, slipsCovered=true. No-op.
- First PALMS submit with prior slipsDraft (5 meetings PALMS, 1 slipsDraft): 5 ≥ 0+1 → clear.
- PALMS 2→2 (no lock yet), slipsDraft 1: 2 ≥ 2+1=3 → false → keep. Stored: 2+1=3.
- PALMS 2→3 (lock happened), slipsDraft 1: 3 ≥ 2+1=3 → true → clear. Stored: 3.
- PALMS 3→3 after a clear, fresh slipsDraft 1 added: 3 ≥ 3+1=4 → false → keep. Stored: 3+1=4.

**Slips path is intentionally not changed.** Slips submit always replaces the prior slipsDraft (the rawRowData rewrite at line 875 / 918), so chained double-counts can't accumulate from the slips side.

**Bonus fix in slips-only-create branch (lines 925-942)**: the create currently does NOT set `rawRowData`, so a later PALMS submit can't see the slipsDraft it should preserve. Add `rawRowData: { slipsDraft } as Prisma.InputJsonValue` to the create payload.

## Fix 3 — `reportType = 'MONTHLY'` filter on calculator reads

**File**: [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts).

`ReportType` is already imported. Add the filter to all four read sites:

- **Line 124-130** (`getRawActivityData`): add `reportType: ReportType.MONTHLY` to the `where` clause.
- **Line 159-164** (`getRolling6MonthData`): same.
- **Line 193-198** (`getRolling6MonthActivityData`): same.
- **Line 559-564** (`recalculateAllScores` distinct-months query): same.

## Tests

Vitest is the framework. No tests currently exist for the scoring calculator or BNI submit route — both files are new. Prisma is mocked via `vi.mock("@/lib/prisma", ...)` (pattern from [src/app/api/chapters/[chapterId]/seating/__tests__/route.test.ts:13-36](src/app/api/chapters/[chapterId]/seating/__tests__/route.test.ts#L13-L36)).

### New: `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts`

Three tests for the PALMS submit path:

1. **Medical counted as attended** — feed a PALMS member row with `presentCount=2, absentCount=1, lateCount=1, medicalCount=1, substituteCount=1`. Assert stored `attendanceCount=5` and `totalMeetings=6`.
2. **slipsDraft kept when PALMS hasn't caught up** — pre-seed a row with `rawRowData.palmsBase.totalMeetings=2` and `rawRowData.slipsDraft={ totalMeetings:1, attendanceCount:1, oneToOnes:1 }`. Submit new PALMS with `totalMeetings=2`. Assert stored `totalMeetings=3`, `oneToOnes` includes the +1, and `rawRowData.slipsDraft` persists.
3. **slipsDraft cleared when PALMS catches up** — same pre-seed but submit new PALMS with `totalMeetings=3`. Assert stored `totalMeetings=3` (no double-count) and `rawRowData.slipsDraft` is `null` in the stored mergedRaw.

### New: `src/lib/scoring/__tests__/calculator.test.ts`

One test for the reportType filter:

4. **SLIPS_AUDIT rows ignored by `getRolling6MonthActivityData`** — mock `prisma.rawActivityData.findMany` to return both a MONTHLY row (`oneToOnes: 5`) and a SLIPS_AUDIT row (`oneToOnes: 99`) for the same `(memberId, reportMonth)`. Assert returned `monthlyActivityData[i].oneToOnes` is 5, not 104, and that the `where` clause passed to Prisma included `reportType: 'MONTHLY'`.

Tests must pass under `npm run test:unit`.

## Re-import + recalc procedure (post-deploy)

After the MR merges and the auto-deploy completes:

**Step 1 — Trigger PALMS re-fetch for past 6 months.** A manual-trigger endpoint exists at [src/app/api/chapters/[chapterId]/bni-fetch/route.ts](src/app/api/chapters/[chapterId]/bni-fetch/route.ts), accepting `{ reportTypes: ["PALMS"], reportMonth: "YYYY-MM" }`. Auth: chapter admin or super admin.

For Kronos (chapter id `612ceca3-d861-473f-981e-45e24f249c9b`), submit 6 jobs:

```
2025-11, 2025-12, 2026-01, 2026-02, 2026-03, 2026-04
```

The PALMS scraper accepts `reportMonth` (verified at [worker/src/browser/report-download.ts:23-65](worker/src/browser/report-download.ts#L23-L65)). The upsert path replaces aggregates and merges JSON keys — preserves `lifetimeSponsorships` (sponsor data) but overwrites the buggy `attendanceCount` / `totalMeetings` / `oneToOnes` / etc.

Trigger via a small ad-hoc script (`scripts/refetch-palms-6mo.mjs`) that POSTs to the endpoint 6 times. One-shot, not committed.

**Step 2 — Wait for jobs to complete.** Poll `GET /api/chapters/:chapterId/bni-fetch/status` (or watch worker logs via `ssh bni@192.168.2.25 docker logs --tail=50 -f bni-tlr-bni-worker-1`).

**Step 3 — Recalculate scores.** `POST /api/chapters/612ceca3-d861-473f-981e-45e24f249c9b/scores/recalculate` (SUPER_ADMIN only — confirmed at [src/app/api/chapters/[chapterId]/scores/recalculate/route.ts:16-19](src/app/api/chapters/[chapterId]/scores/recalculate/route.ts#L16-L19)). Idempotent — overwrites all `MonthlyScore` rows with `scoringRulesVersion = '1.0'`.

**Step 4 — Verify** (see Verification).

## Verification

1. **Unit tests**: `npm run test:unit` — all green (4 new tests + existing).
2. **Type + lint**: `npx tsc --noEmit` and `npm run lint` clean.
3. **Build**: `npm run build` succeeds.
4. **Audit re-run** (post deploy + re-import + recalc): re-export prod April scores via the same SSH+psql query used during the audit, then re-run the audit script (`tmp_audit_compare.mjs`) against `Evolution.csv`. Expectations:
   - Tejas Shah: Δ −15 → ~0
   - −5 cluster (currently 20 members): collapses to single digits
   - Mean |Δ|: drops from 2.09 toward < 1.0
   - Color-band mismatches (currently 6): drops as the underlying score gap closes
5. **Spot-check a sample**: pick 3 members across the gap spectrum (one big-gap, one −5 cluster, one matched) and confirm their post-fix `RawActivityData` row's `attendanceCount`/`totalMeetings`/`oneToOnes` match BNI's PALMS reading.

If anything is still mismatched after fixes + re-import, fetch BNI Connect Monthly Summary numbers for those members and reconcile.

## Files modified

- [src/app/api/internal/bni-fetch/submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts) — Fixes 1a, 1b, 2 (and the slips-only create rawRowData enhancement)
- [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts) — Fix 3 (4 read sites)

## Files added

- `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts` (3 tests)
- `src/lib/scoring/__tests__/calculator.test.ts` (1 test)

## Branch / MR

- Worktree: `.worktrees/scoring-import-bugfixes/`
- Branch: `fix/scoring-import-bugfixes` (off `main`)
- Single MR to GitLab `gitlab` remote
- Pre-commit gate: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
- Per `docs/AGENT_EXECUTION_GUIDE.md`: auto-merge + auto-deploy after CI green; watch for deploy success signal before triggering Step 1 of re-import.

## Out of scope (separate)

- Inactive-member filter on public scoring views (Amey Upadhye scored despite INACTIVE) — cosmetic.
- Adjusting `DEFAULT_SCORING_RULES` thresholds in [src/lib/validations/scoring-rules.ts](src/lib/validations/scoring-rules.ts) — wait for post-fix audit.
- Deeper slipsDraft mechanism (e.g. tracking the explicit `meetingDate` in slipsDraft JSON) — only needed if the totalMeetings-based detection rule turns out insufficient.
