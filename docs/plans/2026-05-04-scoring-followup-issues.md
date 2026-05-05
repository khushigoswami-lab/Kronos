# Scoring follow-up issues — discovered during April 2026 audit

## Context

After [2026-05-04-scoring-import-bug-fixes.md](2026-05-04-scoring-import-bug-fixes.md) deployed and the past 6 months of PALMS were re-imported, the audit re-run closed 9 of 27 gaps — but several systematic mismatches remain. Investigation of specific members (Anuj Anjaria −5, Abhishek Mandhania −11) surfaced three more bugs and one threshold-table mismatch. All four are **separate** from the bugs already fixed in MR !157.

This plan groups them so they're addressed together in the next iteration. Sasha confirmed the underlying activity counts (P/L/M/S, RefG/RefR, 1-2-1, CEU, visitors, TYFCB) are correct in our DB — the remaining gaps are aggregation/storage bugs and threshold-rule differences, not import bugs.

## Issues

### Issue A — slipsDraft cache not cleared on PALMS re-import

**Severity:** High (affects every member's most-recent-month score)

**Root cause:** The catch-up rule from MR !157 is `newPalmsBase.totalMeetings >= prevPalmsBase.totalMeetings + slipsDraft.totalMeetings`. This fires when PALMS *increases past* the cached slip — but on a re-import where PALMS reports the same totalMeetings as before, the rule misses. Result: the cached slipsDraft persists indefinitely once stored, double-counting attendance/1-2-1/refs/CEU/visitors/TYFCB on every re-import.

**Evidence:** Confirmed for all 86 April rows on prod after the re-fetch. Examples:
- Anuj Anjaria April: palmsBase totalMeetings=5, slipsDraft totalMeetings=1 → stored 6 (still inflated).
- Abhishek Mandhania April: same 5+1=6 inflation; CEU 45+1=46, refG 14+2=16, 1-2-1 21+3=24.

**Constraint:** the fix has to work for the **live rolling 6-month window** — not just retrospective audit of fully-closed months. During the current month, before BNI locks the latest week's PALMS, slipsDraft is the only source of current-week activity. "Always clear on PALMS submit" would briefly black-hole that current-week data between scrape runs.

**Fix — two-layer defense: status filter at slips submit + calendar-aware safety net at PALMS submit.**

The HTML parser at [src/lib/import/html-parser.ts:369-371](src/lib/import/html-parser.ts#L369-L371) already extracts a `Status: Draft|Complete` value into `metadata.status`. The slips submit doesn't currently read it. The fix uses status as the **primary** lifecycle signal: only `Draft` slips are kept in `slipsDraft` — once BNI flips a slip to `Complete` (which only happens after PALMS finalizes that meeting), the next slips scrape causes us to drop the cache. The calendar/date check at PALMS submit is a safety net for the case where slips runs less often than PALMS or where a re-import happens long after the fact.

**Layer 1 — Slips submit (primary):**

[src/app/api/internal/bni-fetch/submit/route.ts:803-826](src/app/api/internal/bni-fetch/submit/route.ts#L803-L826) — at the top of the slips processor, branch on `slipsData.metadata?.status`:

```ts
const slipStatus = slipsData.metadata?.status; // "Draft" | "Complete" | undefined

// Always wipe the cached slipsDraft first — it's about to be replaced or invalidated.
const wipeCachedSlipsDraft = async (memberId: string) => {
  const existing = await prisma.rawActivityData.findUnique({ /* ... */ });
  if (!existing) return;
  const raw = (existing.rawRowData as Record<string, unknown> | null) ?? {};
  if ("slipsDraft" in raw) {
    const { slipsDraft: _, ...rest } = raw;
    await prisma.rawActivityData.update({
      where: { id: existing.id },
      data: { rawRowData: rest as Prisma.InputJsonValue },
    });
  }
};

if (slipStatus === "Complete") {
  // Slip is finalized in PALMS. Wipe any stale slipsDraft for this month and stop.
  // Don't write a new slipsDraft.
  for (const match of slipsMatch.matched) {
    if (match.memberId) await wipeCachedSlipsDraft(match.memberId);
  }
  return { /* success: true, no slipsDraft persisted */ };
}

// status === "Draft" (or unknown): proceed with the existing slipsDraft write,
// but include meetingDate for the safety-net check at PALMS submit time.
const slipsDraft = {
  meetingDate: slipsData.metadata?.dateTo ?? null,   // NEW
  attendanceCount: attended,
  totalMeetings: 1,
  // ... existing fields
};
```

This makes the slips submit **self-clearing on status transition**: once BNI flips Draft → Complete (which happens after PALMS lock), the next slips scrape wipes our cached slipsDraft.

**Layer 2 — PALMS submit (safety net):**

If the slips scraper hasn't run since BNI flipped status, slipsDraft could still be cached. PALMS submit checks if its coverage subsumes the slip's meetingDate:

```ts
function palmsCoversSlipDate(opts: {
  reportMonth: string;             // "2026-05"
  palmsTotalMeetings: number;      // e.g. 1 (PALMS locked the May 6 meeting)
  slipMeetingDate: string | null;  // "2026-05-06"
  meetingDay: MeetingDay;
}): boolean {
  if (!opts.slipMeetingDate || opts.palmsTotalMeetings <= 0) return false;
  const nthMeetingDate = computeNthMeetingDayOfMonth(
    opts.reportMonth, opts.palmsTotalMeetings, opts.meetingDay
  );
  return new Date(opts.slipMeetingDate) <= nthMeetingDate;
}
```

`computeNthMeetingDayOfMonth("2026-05", 1, "WEDNESDAY")` returns May 6, 2026 (the first Wed of that month). If `palmsCoversSlipDate(...)` returns true → drop slipsDraft. Otherwise keep it.

The chapter's `meetingDay` is on the `Chapter` row already loaded by the PALMS handler — pass it through to `aggregatePalmsRow()`.

**Why both layers:**
- Status filter is faster and exact — uses BNI's own state machine. Cleans up immediately on the next slips scrape after lock.
- Date check is a backup. Handles: (a) re-imports of historic months where slips scrape no longer runs for that month; (b) windows where slips scrape lags PALMS scrape; (c) any data loaded prior to the status-filter rollout.

Together, every typical lifecycle path converges on a clean state.

**Edge cases (verified during planning):**

Status-filter primary cases:

| Event | Slip status seen | Slips submit action |
|---|---|---|
| Wed post-meeting, slip filed | Draft | Wipe old slipsDraft, store new one with `meetingDate` |
| Wed late night, BNI locks slip | Complete | Wipe old slipsDraft, do not write a new one |
| Thu morning, scrape reads same Complete slip | Complete | No slipsDraft re-created (still wiped) |
| Following Wed, new draft slip generated | Draft | Wipe old slipsDraft (if any), store new one |

Date-check safety-net cases (when status filter alone wouldn't catch it):

| State | Slip date | PALMS total | Nth meeting | Covered? | Action |
|---|---|---|---|---|---|
| Re-import historic month, slipsDraft cached from a year ago, no current slips scrape | 2025-12-31 | 4 (full Dec) | Dec 31 (4th Wed of Dec 2025) | yes | Clear slipsDraft on PALMS submit |
| Wed evening, slip Draft + cached, before PALMS scrape | 2026-05-06 | 0 (no May meetings yet locked) | — | no | Keep slipsDraft (current-week visibility preserved) |
| Wed late night, PALMS scrape after lock, status flip not yet scraped | 2026-05-06 | 1 | May 6 | yes | Clear slipsDraft (PALMS lock already covers it) |
| New slip Draft for May 13 before May 13 lock | 2026-05-13 | 1 | May 6 | no | Keep slipsDraft (next week's data preserved) |

Idempotent, calendar-aware, no current-week visibility gap.

**Open question — future-meeting placeholder slips:** Sasha clarified that BNI's slip for the next meeting is generated on the previous meeting day. If those forward-looking drafts have `totalMeetings: 1` but zero activity counts (because the meeting hasn't happened yet), they'd briefly inflate the denominator for per-week rates between generation and PALMS lock. Investigate during execution: if `slipsDraft.attendanceCount` is 0 alongside `totalMeetings: 1` and a `meetingDate` in the future, drop the `totalMeetings: 1` contribution (treat as a placeholder, not a real meeting). Need one more data sample (Sasha to flag a member with a fresh forward-looking slip) to confirm shape before coding.

**Files:**
- [src/app/api/internal/bni-fetch/submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts) — slips path: branch on `metadata.status`; on `Complete` (or non-Draft), wipe cached slipsDraft and skip; on `Draft`, write slipsDraft with `meetingDate` field. PALMS path: pass `meetingDay` and `reportMonth` into `aggregatePalmsRow()`.
- [src/app/api/internal/bni-fetch/submit/aggregate.ts](src/app/api/internal/bni-fetch/submit/aggregate.ts) — replace `slipsCovered` rule with `palmsCoversSlipDate(...)`. Add helper `computeNthMeetingDayOfMonth` (or reuse existing logic from [src/lib/scoring/meeting-days.ts](src/lib/scoring/meeting-days.ts) which already has `getRolling6MonthMeetingData` walking calendar Wednesdays).
- [src/app/api/internal/bni-fetch/submit/__tests__/aggregate.test.ts](src/app/api/internal/bni-fetch/submit/__tests__/aggregate.test.ts) — update existing slipsCovered tests, add cases for the date-check safety-net table above.
- [src/app/api/internal/bni-fetch/submit/__tests__/slips.test.ts](src/app/api/internal/bni-fetch/submit/__tests__/slips.test.ts) (new) — tests for the status-filter layer:
  - status=Draft → slipsDraft written with `meetingDate`
  - status=Complete → existing slipsDraft wiped, no new one written
  - status=Complete on a fresh row (no prior slipsDraft) → no-op
  - status missing/unknown → treat as Draft (defensive default)

**Post-deploy data fix:** One-shot SSH SQL to clear the stale `slipsDraft` from existing April rows for Kronos:

```sql
UPDATE "RawActivityData"
SET "rawRowData" = jsonb_set("rawRowData", '{slipsDraft}', 'null'::jsonb)
WHERE "chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND "reportType" = 'MONTHLY'
  AND "rawRowData"->>'slipsDraft' IS NOT NULL
  AND "rawRowData"->'slipsDraft' != 'null'::jsonb;
```

Then trigger one PALMS re-fetch + recalc to recompute scores from the cleared data.

### Issue B — Sponsor count over-counted by SPONSOR processor

**Severity:** Low for scoring (1 vs 2 both → 5pts); Medium for data integrity.

**Verified blast radius (2026-05-05):** 9 members for Kronos chapter all show DB scoredSum = 2 vs BNI 6mo = 1 (Anuj Anjaria, Deep Patel, Dr. Riddhi Mehta, Kaumil Patel, Mit Patel, Prashant Jani, Shaileen Parikh, Stavan Pandya, Viral Shah). All other members agree with BNI's count.

**Root cause:** [src/app/api/internal/bni-fetch/submit/route.ts:597-606](src/app/api/internal/bni-fetch/submit/route.ts#L597-L606) — the SPONSOR processor writes the same `rollingCount` to a single month's `sponsorships` integer, never clears stale values, and never attributes per-month:

```ts
await prisma.rawActivityData.updateMany({
  where: { memberId, reportMonth, reportType: "MONTHLY" }, // ← only the submit's reportMonth
  data: { sponsorships: rollingCount },                    // ← writes the FULL 6mo count
});
```

The calculator at [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts) sums `sponsorships` across all 6 months (`data.reduce((sum, d) => sum + d.sponsorships, 0)`). So when SPONSOR submit runs twice with different `reportMonth` values, the same rolling count gets stamped onto two different months and summed to 2× the real value.

The 9 affected members are exactly those who had ≥1 sponsorship in the rolling window during BOTH SPONSOR runs that targeted different months. Members whose sponsorship dropped out of the rolling window between runs, or whose only sponsorship arrived after the second run, show 1 (correct). PALMS submit's update branch ([line 477-490](src/app/api/internal/bni-fetch/submit/route.ts#L477-L490)) doesn't touch `sponsorships`, so stale values persist forever.

**Fix — Design A (per-month attribution, idempotent):**

Replace lines 593-606 of [submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts) with three steps:

```ts
const rollingMonths = getRolling6Months(reportMonth);

// 1. Wipe stale sponsorships across the rolling window for the whole chapter.
await prisma.rawActivityData.updateMany({
  where: { chapterId, reportMonth: { in: rollingMonths }, reportType: "MONTHLY" },
  data: { sponsorships: 0 },
});

// 2. Group records by (sponsorName, applicationMonth).
const sponsorMonthCount = new Map<string, Map<string, number>>();
for (const record of sponsorData.records) {
  const appDate = parseAppDate(record.applicationDate || "");
  if (!appDate) continue;
  const ym = `${appDate.getFullYear()}-${String(appDate.getMonth() + 1).padStart(2, "0")}`;
  if (!rollingMonths.includes(ym)) continue;
  const key = normalizeName(record.sponsorName);
  if (!sponsorMonthCount.has(key)) sponsorMonthCount.set(key, new Map());
  const inner = sponsorMonthCount.get(key)!;
  inner.set(ym, (inner.get(ym) || 0) + 1);
}

// 3. For each matched sponsor, write count per application month.
for (const [normalizedName, monthCounts] of sponsorMonthCount.entries()) {
  // ... match member, handle unmatched as before ...
  for (const [month, count] of monthCounts.entries()) {
    await prisma.rawActivityData.updateMany({
      where: { memberId, reportMonth: month, reportType: "MONTHLY" },
      data: { sponsorships: count },
    });
  }
  // lifetimeSponsorships in rawRowData unchanged (existing logic, lines 608-621).
}
```

Import `getRolling6Months` from [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts) (already exported).

**Properties:**
- **Idempotent** — re-running SPONSOR submit produces the same DB state.
- **Self-healing** — step 1 wipes the existing 9 inflated rows on the first re-run.
- **Correct attribution** — each sponsorship lives in its actual application month.
- **Cross-month accurate** — a sponsor with 2 sponsorships in different months gets `sponsorships=1` on each row, summing to 2 (matches reality).

**Tests for `__tests__/sponsor.test.ts` (new):**
1. Two records for same sponsor in different months → both rows get `sponsorships=1`, calculator sum = 2.
2. Re-run with same input → assert state unchanged (idempotency).
3. Stale row with `sponsorships=2` from prior buggy run + one fresh record → assert row reset to 1.
4. Sponsor with record outside the rolling window → no update to that row.
5. Unmatched sponsor name → reported in `unmatchedSponsors`, no DB writes.

**Audit query (post-fix verification):**

```sql
-- Should return 0 rows after fix + one SPONSOR re-run
WITH bni_truth AS (
  -- The 6mo BNI sponsor truth (from temp/Sponsor.csv loaded into a table or scripted)
  SELECT 'sponsor name' AS name, 1 AS bni_count -- ...
)
SELECT m."firstName" || ' ' || m."lastName" AS name,
       SUM(rad.sponsorships) AS scored_sum
FROM "RawActivityData" rad
JOIN "Member" m ON m.id = rad."memberId"
WHERE rad."chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND rad."reportType" = 'MONTHLY'
  AND rad."reportMonth" IN ('2025-11','2025-12','2026-01','2026-02','2026-03','2026-04')
GROUP BY m.id, name
HAVING SUM(rad.sponsorships) > (SELECT bni_count FROM bni_truth WHERE bni_truth.name = ...);
```

For an immediate sanity check, this simpler version flags any member with `scored_sum > 1` since BNI 6mo has at most 1 per affected member in this audit:

```sql
SELECT m."firstName" || ' ' || m."lastName" AS name, SUM(rad.sponsorships) AS scored_sum
FROM "RawActivityData" rad JOIN "Member" m ON m.id = rad."memberId"
WHERE rad."chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND rad."reportType" = 'MONTHLY'
  AND rad."reportMonth" IN ('2025-11','2025-12','2026-01','2026-02','2026-03','2026-04')
GROUP BY m.id, name HAVING SUM(rad.sponsorships) > 1;
```

Currently returns the 9 affected members; should return 0 after the fix + one SPONSOR re-run.

### Issue C — Visitor threshold table — RESOLVED, no change needed

Sasha confirmed (2026-05-05) the chapter's published visitor scoring is `0→0, 1→5, 2→10, 3→15, 4→20, ≥5→25`. This matches our `DEFAULT_SCORING_RULES.visitor` table at [src/lib/validations/scoring-rules.ts:112-123](src/lib/validations/scoring-rules.ts#L112-L123) exactly. **Our visitor scoring is correct.** No code change required.

The −5 gap previously attributed to "BNI's visitor table is one bucket more generous" is therefore not from our threshold table. The likely sources for the residual −5/−11 cluster gaps are:

- BNI-side scoring mistakes for individual members (Sasha confirmed at least Anuj's case is BNI's bug).
- Stale membership-fee value in our DB at audit time (see Issue D below — fee was 52,910 in DB but had been updated to 45,795; TYFCB ratios were therefore depressed).

### Issue D — Membership-fee staleness, NOT a rounding bug — RESOLVED

Earlier I described this as "TYFCB threshold rounding" — that was wrong framing. The real cause: the chapter `membershipFee` was updated from 52,910 to 45,795 on 2026-05-05 10:08 UTC, but the last `MonthlyScore` recalc happened earlier the same day at 08:36 UTC, so all `MonthlyScore` totals still reflect the old fee divisor. With the new fee, several members move bucket on TYFCB:

| Member | TYFCB amount | Old ratio (52,910) | App pts (old) | New ratio (45,795) | App pts (new) | Δ |
|---|---|---|---|---|---|---|
| Abhishek Mandhania | 728,719 | 13.78 | 3 | 15.91 | 4 | +1 |
| Bhavita Dave | 808,455 | 15.28 | 4 | 17.65 | 4 | 0 |
| _(others to be enumerated post-recalc)_ | | | | | | |

**Action — operational, not code:**

1. Trigger one PALMS re-fetch for any month for Kronos. The post-PALMS auto-recalc fires `recalculateAllScores()` which recomputes every `MonthlyScore` with the fresh fee. **Done at 2026-05-05 10:17 UTC** (BniFetchJob `691021ff-22ef-4525-bfe5-a2ef1546917e` queued).
2. After completion, re-run [tmp_audit_compare.mjs](tmp_audit_compare.mjs) to capture the new gap distribution.

**Long-term consideration — auto-recalc on fee change:** today nothing triggers a recalc when the chapter's `membershipFee` is updated. If editing fee is rare, manual recalc is fine. If it's expected to change occasionally, we should hook the chapter-update endpoint to call `recalculateAllScores(chapterId)` async after a fee change. Tracked as a future enhancement, not part of this MR.

## Out of scope (deferred)

- The remaining 88 vs 93 gap for Anuj Anjaria with all counts correct — Sasha attributed this to a BNI-side mistake; not a fix in our code.
- The +5 for Stavan Pandya (0 visitors, max everywhere else) — needs a separate investigation post-fee-recalc; possibly attendance denominator (25/27 = 92.6% → 5pts in our table but might round to 96% in BNI's view), or another BNI-side error.
- Adjusting the 1-2-1 / referral / attendance threshold tables — only revisit if post-fee-recalc audit shows systematic gaps that aren't BNI-side errors.

### Issue E — Auto-recalc on chapter `membershipFee` change

**Severity:** Medium (fee change without recalc gives stale TYFCB scores until the next scheduled PALMS scrape, which can be days).

**Root cause:** The chapter-update endpoint that lets admins edit `membershipFee` does not currently invoke `recalculateAllScores(chapterId)`. The next score correction relies on the worker's PALMS scrape happening, then post-PALMS auto-recalc firing. We saw this exact gap today: fee was edited at 10:08 UTC, last recalc was 08:36 UTC; required a manual PALMS-job queue at 10:17 to trigger the recalc.

**Fix:** in the chapter-update endpoint (likely [src/app/api/chapters/[chapterId]/route.ts](src/app/api/chapters/[chapterId]/route.ts) PATCH handler — verify path during execution), after `prisma.chapter.update(...)`, if `membershipFee` was changed, fire `recalculateAllScores(chapterId).catch(err => console.error(...))` async (same pattern as PALMS submit).

**Note on csv-import preservation:** the existing `storeMonthlyScore()` at [src/lib/scoring/calculator.ts:397-449](src/lib/scoring/calculator.ts#L397-L449) sets `scoringRulesVersion: "1.0"` unconditionally on update. This means a recalc would **overwrite csv-import rows** for past months — which Sasha explicitly forbade. We need to add a guard: skip update if the existing row's `scoringRulesVersion === 'csv-import'`. This makes recalc safe to fire on any trigger without clobbering frozen BNI-published values.

**Files:**
- [src/app/api/chapters/[chapterId]/route.ts](src/app/api/chapters/[chapterId]/route.ts) — PATCH handler triggers recalc on fee change.
- [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts) — `storeMonthlyScore()`: skip update when target row is csv-import.

**Tests:**
1. Chapter PATCH with `membershipFee` change → assert `recalculateAllScores` is called.
2. Chapter PATCH without `membershipFee` change → assert recalc not triggered.
3. `storeMonthlyScore` against an existing csv-import row → assert row unchanged (version stays csv-import, totalScore unchanged).
4. `storeMonthlyScore` against an existing 1.0 row → updates as today.
5. `storeMonthlyScore` against no existing row → creates with 1.0 as today.

## Verification plan

After the issues are addressed in a single follow-up MR (Issue C dropped — visitor table already matches BNI, confirmed; Issue D dropped — was just stale fee, no rounding bug).

1. Run `npm run test:unit` — new tests for the status+date slipsDraft clear, sponsor per-month attribution + idempotency, csv-import preservation, fee-change auto-recalc, plus existing.
2. Deploy + auto-rollout.
3. Trigger PALMS re-fetch for past 6 months for Kronos. With the new status+date rule, fully-closed past months' slipsDraft entries get cleared on the first re-import.
4. Trigger SPONSOR re-fetch (one run is enough; step-1 wipe + per-month attribution self-heals the 9 inflated rows).
5. **Run the dry-run audit script** (new — see below) to see our calculator's true output without touching `MonthlyScore`. csv-import rows for past months stay intact (Sasha's directive).
6. Expectations from the dry-run:
   - All 9 sponsor-inflated members drop from DB scoredSum=2 to BNI-correct counts (currently 1 each).
   - Tejas Shah's calculator output: 40 → 45 (referral 1.22→1.27/wk crosses 1.25 threshold once slipsDraft cache is cleared from the rolling denominator).
   - Abhishek Mandhania's calculator output: 78 → 79 (+TYFCB 1 from new fee). Residual −10 vs BNI's 89 is unexplained-by-our-bugs and may need a BNI-side conversation.
   - Stavan Pandya / Tejas Shah / others with sub-96% attendance — investigate post-cache-clear if 92.6% lands at 5pts (our table) vs BNI's reading.

### Dry-run verification script (new)

[scripts/audit-calculator-vs-bni.ts](scripts/audit-calculator-vs-bni.ts) — read-only audit that:

1. Reads BNI's Evolution.csv from a path arg.
2. For each active member of the chapter:
   - Calls `calculateMemberScore(memberId, '2026-04', chapterId)` directly (no DB write).
   - Sums the 7 component scores → app-calculated total.
   - Compares against BNI's CSV total.
3. Prints a per-member delta table + writes `tmp_audit/dry-run-result.json`.

This sidesteps the csv-import overwrite issue entirely — we never write to `MonthlyScore`, so Evolution scores stay frozen as Sasha required.

Run via `node --loader tsx scripts/audit-calculator-vs-bni.ts --csv ./Evolution.csv --month 2026-04 --chapter kronos`.

### Live-system regression check (post-deploy, ongoing)

Because the slipsDraft fix changes mid-month behaviour, watch the next 1-2 Wednesdays in production:

- **Wed pre-meeting:** PALMS shouldn't have a new meeting yet. Member's stored `totalMeetings` for the current month should equal last week's count.
- **Wed post-meeting, before lock (~9 AM–9 PM IST):** SLIPS scrape captures the pending slip. Member's stored count should = last week's count + 1, and `rawRowData.slipsDraft.meetingDate` should equal today's Wed.
- **Wed late night, after lock:** PALMS scrape sees the new meeting. `slipsDraft` should be cleared (`palmsCoversSlipDate` returns true). Member's stored count unchanged (PALMS now contains the meeting that slipsDraft was tracking).
- **Thu+:** stable until the next slip.

Sanity SQL to spot-check on any Thursday:

```sql
SELECT m."firstName" || ' ' || m."lastName" AS name,
       rad."totalMeetings" AS stored_total,
       (rad."rawRowData"->'palmsBase'->>'totalMeetings')::int AS palms_total,
       rad."rawRowData"->'slipsDraft'->>'meetingDate' AS slip_date
FROM "RawActivityData" rad JOIN "Member" m ON m.id = rad."memberId"
WHERE rad."chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b'
  AND rad."reportType" = 'MONTHLY'
  AND rad."reportMonth" = TO_CHAR(NOW(), 'YYYY-MM');
```

If on Thursday morning some member has `stored_total > palms_total + 1` or a `slip_date` older than the most-recent locked Wednesday, the rule isn't holding.

## Files modified (planned)

- [src/app/api/internal/bni-fetch/submit/aggregate.ts](src/app/api/internal/bni-fetch/submit/aggregate.ts) — replace `slipsCovered` rule with date-aware `palmsCoversSlipDate`; signature gains `reportMonth` and `meetingDay`
- [src/app/api/internal/bni-fetch/submit/__tests__/aggregate.test.ts](src/app/api/internal/bni-fetch/submit/__tests__/aggregate.test.ts) — update existing tests + add cases for: pre-lock keep, post-lock clear, historic re-import clear, future-week slip kept
- [src/app/api/internal/bni-fetch/submit/route.ts](src/app/api/internal/bni-fetch/submit/route.ts) — slips path branches on `metadata.status`: Complete wipes slipsDraft, Draft stores it with `meetingDate`; PALMS path passes `reportMonth` and chapter `meetingDay` into `aggregatePalmsRow()`; SPONSOR processor: per-month attribution + chapter-wide pre-clear (replaces lines 593-606)
- New: [src/app/api/internal/bni-fetch/submit/__tests__/slips.test.ts](src/app/api/internal/bni-fetch/submit/__tests__/slips.test.ts) — 4 cases for the status-filter layer
- New: [src/app/api/internal/bni-fetch/submit/__tests__/sponsor.test.ts](src/app/api/internal/bni-fetch/submit/__tests__/sponsor.test.ts) — 5 cases for the new sponsor logic
- [src/lib/scoring/meeting-days.ts](src/lib/scoring/meeting-days.ts) — possibly export `computeNthMeetingDayOfMonth()` helper if not already factor-able from existing code
- [src/lib/scoring/calculator.ts](src/lib/scoring/calculator.ts) — `storeMonthlyScore()`: skip update when target row is `scoringRulesVersion='csv-import'` (preserves Sasha's directive to not overwrite Evolution scores)
- [src/lib/scoring/__tests__/calculator.test.ts](src/lib/scoring/__tests__/calculator.test.ts) — add csv-import-preservation tests
- [src/app/api/chapters/[chapterId]/route.ts](src/app/api/chapters/[chapterId]/route.ts) — PATCH handler triggers `recalculateAllScores(chapterId)` async when `membershipFee` changes
- New: [scripts/audit-calculator-vs-bni.ts](scripts/audit-calculator-vs-bni.ts) — read-only dry-run audit script (does not write to DB)

## Branch / MR

- Worktree: `.worktrees/scoring-followup-issues/`
- Branch: `fix/scoring-followup-issues` (off `main`)
- Single MR after all four issues are addressed
