# Rules-Based Slides — Data Sources & Champions Expansion

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

> **Audit note (2026-04-17, post-health-branch):** This plan depends on Plan 1 (`feat/ppt-rules-classification-refactor`) having merged. Plan 1 was itself re-audited after the concurrent `feat/ppt-slide-health-exclusivity` branch merged. Key context carried forward:
> - `src/lib/ppt/rules-based-counts.ts` already exists and feeds `/api/ppt/slide-health`. After Plan 1 it also includes `fiveConsecutiveGreen`. This plan's new data sources (PALMS / SLIPS_AUDIT) may require extending `RulesBasedCounts` further — see Task 6 Step 1.
> - `RoleSlideMapping` no longer has `slideTemplateKey`; `slideId` is `@unique`. Not touched here, but means any existing health queries assuming the old schema are already stale-proof.
> - Catalog lookups go through `SLIDE_SPEC_MAP` from `@/lib/ppt-slides` (no `slide-template-lookup` helper exists; it was removed in commit `fd333f6`).

**Goal:** Switch three rules-based slide groups to their correct BNI report sources (PALMS / SLIPS_AUDIT), and expand "Champions of the Month" from a single slide to up to 4 auto-generated per-category slides (empty-skip, tied members included).

**Architecture:** Single Next.js branch `feat/ppt-rules-data-sources`, branched AFTER `feat/ppt-rules-classification-refactor` has merged to `main`. Pure helpers per domain (champion selection, last-month PALMS fetch, latest-SLIPS_AUDIT fetch) extracted under `src/lib/ppt/rules/` with TDD. Catalog stays unchanged except for any auto-expanded sub-slide keys the `champion` template emits.

**Tech Stack:** Next.js 16, Prisma 5.22, PostgreSQL 15, TypeScript, `.mjs` + `.ts` dual-module pattern. Tests: `node:test` + `.mjs` under `tests/unit/`. Currency formatting via `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`.

**Preconditions:**
- `feat/ppt-rules-classification-refactor` merged to `main`. All 7 moved slides live in `src/lib/ppt/generators/rules-based.ts` and `slide_21b` is implemented.
- PALMS data is imported as `RawActivityData { reportType: 'MONTHLY', reportMonth: 'YYYY-MM' }`. Confirmed at [schema.prisma:32-36 (ReportType enum)](prisma/schema.prisma#L32-L36) and [schema.prisma:196-226 (RawActivityData)](prisma/schema.prisma#L196-L226).
- SLIPS_AUDIT data is imported as `RawActivityData { reportType: 'SLIPS_AUDIT' }`. Note on storage shape: see Task 0 Step 3 below — we need to confirm how a single "week" is keyed.

**Scope hard limits:**
- No changes to `slide_18`, `slide_21`, `slide_21b`, `slide_46`, `slide_66`, `slide_87`.
- No change to `MonthlyScore` — we are only changing READ sources for 5 slides (`37`, `58`, `83`, `84`, `85`, `86`).
- No Python (`ppt-service/`) changes UNLESS the `champion` template cannot render tied-members; in that case flag and stop, don't freelance.
- No schema migration.

**Decisions captured in the brainstorming session (2026-04-17):**

1. `slide_58_referral_last_month` — source = PALMS (`reportType: 'MONTHLY'`) for **calendar previous month** (e.g. today 2026-04-17 → `"2026-03"`). Sum `referralsGiven` across **ACTIVE** members only.
2. Weekly stats (`slide_83–86`) — source = latest SLIPS_AUDIT snapshot (see Task 0 Step 3 for weekly-keying clarification). Slides become **single-stat** (drop the "Per Member" box on 83/84). Currency is **INR** (already confirmed).
3. `slide_37_champions` — **auto-expand pattern, mirrors `slide_18_club_recognition`**: 1 populated sub-slide per champion category, empty-skip. Four categories total (Highest-Score champion is **removed**):
   - Most Referrals — top `referralsGiven`
   - Most 1-2-1s — top `oneToOnes`
   - Most Visitors — top `visitorsInvited`
   - Most TYFCB — top `tyfcbValue` (INR)
   Source: PALMS for calendar previous month. ACTIVE members only. **Ties: show all tied members** on that category's slide. Skip a category if the top value is 0.
4. When SLIPS_AUDIT / PALMS data is genuinely missing for the target window, the slide is skipped — but "it should not be missing" in practice, so we don't render placeholder text or fall back to older data.
5. Currency format: `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })` → e.g. `₹1,25,000`.

**Open implementation questions flagged for the executing session (do NOT skip — ask user if unsure):**

- **[Q-A]** `slide_58`'s second stat box today is `{ value: total, label: "Active Members" }`. User didn't explicitly confirm keeping it. Default: KEEP (unchanged second box). If user wants it dropped like 83/84, remove.
- **[Q-B]** SLIPS_AUDIT "this week" mapping — see Task 0 Step 3 investigation. If storage uses `reportMonth` as "YYYY-MM-WW" or `importedAt` as a week marker, adapt. If genuinely ambiguous, STOP and confirm with user before coding.
- **[Q-C]** For a champion-category tie, the Python `champion` template may render only one person per card. If so: (a) show "Name A & Name B" in the `name` field, or (b) emit one card per tied member with the same achievement label. Verify by reading [ppt-service/templates_person.py](ppt-service/templates_person.py) before coding; flag to user if template changes would be needed.

---

## Pre-flight

### Task 0: Branch + baseline + SLIPS_AUDIT storage check

**Step 1: Confirm preceding refactor is merged**

```bash
cd d:/Projects/GoGreen
git fetch origin
git log origin/main --oneline -20 | grep -i "rules-classification"
```
Expected: a commit from `feat/ppt-rules-classification-refactor` appears. If NOT, STOP.

**Step 2: Create branch + baseline**

```bash
git checkout main && git pull
git checkout -b feat/ppt-rules-data-sources
```

Then in parallel:
- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/` → all pass
- `npx next build` → exit 0

**Step 3: Investigate SLIPS_AUDIT storage shape (READ-ONLY)**

Before writing any SLIPS_AUDIT query, verify how "this week" is keyed. Run (SSH to prod, read-only):

```bash
ssh bni@192.168.2.25 "cd /home/bni/bni-tlr && docker compose exec -T db psql -U bni_user -d bni_tlr -c \"SELECT \\\"memberId\\\", \\\"reportMonth\\\", \\\"importedAt\\\", \\\"referralsGiven\\\", \\\"oneToOnes\\\", \\\"visitorsInvited\\\", \\\"tyfcbValue\\\" FROM \\\"RawActivityData\\\" WHERE \\\"reportType\\\"='SLIPS_AUDIT' ORDER BY \\\"importedAt\\\" DESC LIMIT 20;\""
```

Determine which of the following is true:
- **(A)** `reportMonth` holds "YYYY-MM"; SLIPS_AUDIT is **overwritten** each week (only latest row per member exists) → query: `WHERE reportType='SLIPS_AUDIT' ORDER BY importedAt DESC` + dedupe by memberId (latest per member).
- **(B)** `reportMonth` encodes week ("YYYY-WW" or similar); pick the greatest `reportMonth`.
- **(C)** Multiple historical SLIPS_AUDIT rows per member/reportMonth exist, keyed by `importedAt` → latest `importedAt` per member wins.

Document finding at the top of the PR. Tests in Task 3 depend on knowing this.

**Step 4: Read Python champion template**

```bash
grep -nA 40 "def build_champion_slide" ppt-service/templates_person.py
```
Understand what fields each card accepts and whether it supports multi-person cards. This answers `[Q-C]`.

---

## Task 1: Pure helper — "find top member(s) by numeric field, ties included"

**Why:** Champions expansion needs "top referrals", "top 1-2-1s", etc. Same shape. One pure helper, 4 call sites.

**Files:**
- Create: `src/lib/ppt/rules/top-by-metric.mjs`
- Create: `src/lib/ppt/rules/top-by-metric.ts`
- Create: `tests/unit/top-by-metric.test.mjs`

### Step 1: Write failing tests

Create `tests/unit/top-by-metric.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { topByMetric } from "../../src/lib/ppt/rules/top-by-metric.mjs";

const row = (id, value, member = { firstName: "X", lastName: "Y" }) => ({ memberId: id, value, member });

test("returns the single member with the highest value", () => {
  const rows = [row("a", 3), row("b", 5), row("c", 4)];
  const result = topByMetric(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].memberId, "b");
  assert.equal(result[0].value, 5);
});

test("returns all tied members at the top", () => {
  const rows = [row("a", 5), row("b", 5), row("c", 4), row("d", 5)];
  const result = topByMetric(rows);
  assert.deepEqual(result.map((r) => r.memberId).sort(), ["a", "b", "d"]);
});

test("returns empty array when top value is 0", () => {
  const rows = [row("a", 0), row("b", 0), row("c", 0)];
  assert.deepEqual(topByMetric(rows), []);
});

test("returns empty array when top value is negative (shouldn't happen; defensive)", () => {
  const rows = [row("a", -1), row("b", -2)];
  assert.deepEqual(topByMetric(rows), []);
});

test("empty input returns empty array", () => {
  assert.deepEqual(topByMetric([]), []);
});

test("preserves member object on winners", () => {
  const rows = [
    row("a", 10, { firstName: "Alice", lastName: "A" }),
    row("b", 5, { firstName: "Bob", lastName: "B" }),
  ];
  const [winner] = topByMetric(rows);
  assert.equal(winner.member.firstName, "Alice");
});

test("handles decimal values (e.g. tyfcbValue as number)", () => {
  const rows = [row("a", 125000), row("b", 125000.5), row("c", 99999)];
  const result = topByMetric(rows);
  assert.deepEqual(result.map((r) => r.memberId), ["b"]);
});
```

### Step 2: Run; confirm FAIL

Run: `node --test tests/unit/top-by-metric.test.mjs`
Expected: `Cannot find module`.

### Step 3: Implement

Create `src/lib/ppt/rules/top-by-metric.mjs`:

```js
/**
 * Find the row(s) with the maximum `value`. Returns [] if top value is <= 0
 * (callers use this as a "skip if nobody has any" signal) or input is empty.
 * Ties: all tied rows are returned.
 */
export function topByMetric(rows) {
  if (rows.length === 0) return [];
  let max = 0;
  for (const r of rows) if (r.value > max) max = r.value;
  if (max <= 0) return [];
  return rows.filter((r) => r.value === max);
}
```

Create `src/lib/ppt/rules/top-by-metric.ts`:

```ts
import { topByMetric as _topByMetric } from "./top-by-metric.mjs";

export interface MetricRow<M> { memberId: string; value: number; member: M; }

export function topByMetric<M>(rows: MetricRow<M>[]): MetricRow<M>[] {
  return _topByMetric(rows) as MetricRow<M>[];
}
```

### Step 4: Run; confirm PASS + tsc

- `node --test tests/unit/top-by-metric.test.mjs` → all pass
- `npx tsc --noEmit` → exit 0

### Step 5: Commit

```bash
git add src/lib/ppt/rules/top-by-metric.mjs src/lib/ppt/rules/top-by-metric.ts tests/unit/top-by-metric.test.mjs
git commit -m "feat(ppt): add top-by-metric pure helper with ties support"
```

---

## Task 2: Pure helper — calendar previous month

**Why:** Two slides (`slide_37_champions`, `slide_58_referral_last_month`) need "calendar previous month as 'YYYY-MM'". Single helper; unit-testable without mocking `Date`.

**Files:**
- Create: `src/lib/ppt/rules/previous-calendar-month.mjs`
- Create: `src/lib/ppt/rules/previous-calendar-month.ts`
- Create: `tests/unit/previous-calendar-month.test.mjs`

### Step 1: Write failing tests

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { previousCalendarMonth } from "../../src/lib/ppt/rules/previous-calendar-month.mjs";

test("April 17 2026 → 2026-03", () => {
  assert.equal(previousCalendarMonth(new Date("2026-04-17T10:00:00Z")), "2026-03");
});

test("January 5 → previous December of prior year", () => {
  assert.equal(previousCalendarMonth(new Date("2026-01-05T10:00:00Z")), "2025-12");
});

test("first of the month still returns previous month", () => {
  assert.equal(previousCalendarMonth(new Date("2026-04-01T10:00:00Z")), "2026-03");
});

test("December 31 → November same year", () => {
  assert.equal(previousCalendarMonth(new Date("2026-12-31T23:59:59Z")), "2026-11");
});

test("defaults to new Date() when no arg", () => {
  const out = previousCalendarMonth();
  assert.match(out, /^\d{4}-\d{2}$/);
});
```

### Step 2: Run; confirm FAIL, then implement

Create `src/lib/ppt/rules/previous-calendar-month.mjs`:

```js
export function previousCalendarMonth(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
```

Create the `.ts` re-export mirroring the pattern.

### Step 3: Run tests + tsc, commit

```bash
git add src/lib/ppt/rules/previous-calendar-month.mjs src/lib/ppt/rules/previous-calendar-month.ts tests/unit/previous-calendar-month.test.mjs
git commit -m "feat(ppt): add previous-calendar-month helper"
```

---

## Task 3: Switch `slide_58_referral_last_month` to PALMS source

**Why:** Per decision #1, slide 58 should read prev-month PALMS `referralsGiven` summed across ACTIVE members.

**Files:**
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Replace the slide_58 generator block

Find the block (carried over from the classification refactor) that currently produces `slide_58_referral_last_month` from `MonthlyScore` totals. Replace with:

```ts
import { previousCalendarMonth } from "../rules/previous-calendar-month";

const prevMonth = previousCalendarMonth();

const palmsRows = await prisma.rawActivityData.findMany({
  where: {
    chapterId,
    reportType: "MONTHLY",
    reportMonth: prevMonth,
    member: { status: "ACTIVE" },
  },
  select: { referralsGiven: true },
});

if (palmsRows.length > 0) {
  const totalReferrals = palmsRows.reduce((sum, r) => sum + r.referralsGiven, 0);
  slides["slide_58_referral_last_month"] = {
    stats: [
      { value: String(totalReferrals), label: "Referrals Passed" },
      { value: String(palmsRows.length), label: "Active Members" },
    ],
  };
}
```

Note on `[Q-A]`: the second stat box stays as "Active Members" by default. If user wants it dropped, delete the second entry.

### Step 2: Verify

- `npx tsc --noEmit` → exit 0
- `npx next build` → exit 0
- Local: start dev, generate PPT, open slide 58. Compared to the pre-branch prod PPT, the "Referrals Passed" number should now equal the SUM of `referralsGiven` column in the PALMS/MONTHLY raw data for the previous calendar month (verify via psql).

### Step 3: Commit

```bash
git add src/lib/ppt/generators/rules-based.ts
git commit -m "feat(ppt): slide_58 sources from previous-month PALMS data"
```

---

## Task 4: Switch weekly stats (`slide_83–86`) to SLIPS_AUDIT source

**Why:** Per decision #2, weekly-stat slides should read latest SLIPS_AUDIT snapshot. Also drop the "Per Member" second stat box on 83/84.

**Prereq:** Task 0 Step 3 finding on SLIPS_AUDIT storage keying.

**Files:**
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Implement the SLIPS_AUDIT fetch according to Task 0 Step 3 finding

**If shape (A)** — latest row per memberId via `importedAt`:

```ts
// Active member IDs in this chapter
const activeIds = (
  await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true },
  })
).map((m) => m.id);

// Latest SLIPS_AUDIT row per active member
const slipsRows = await prisma.rawActivityData.findMany({
  where: { chapterId, reportType: "SLIPS_AUDIT", memberId: { in: activeIds } },
  orderBy: { importedAt: "desc" },
  select: { memberId: true, referralsGiven: true, oneToOnes: true, visitorsInvited: true, tyfcbValue: true, importedAt: true },
});
const latestByMember = new Map<string, typeof slipsRows[number]>();
for (const r of slipsRows) if (!latestByMember.has(r.memberId)) latestByMember.set(r.memberId, r);
const latest = [...latestByMember.values()];
```

**If shape (B)** — use greatest `reportMonth`; adjust accordingly.

### Step 2: Compute totals and write slides (drop "Per Member" boxes on 83/84)

```ts
const inr = (n: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0,
}).format(n);

if (latest.length > 0) {
  const total121 = latest.reduce((s, r) => s + r.oneToOnes, 0);
  const totalRef = latest.reduce((s, r) => s + r.referralsGiven, 0);
  const totalTyfcb = latest.reduce((s, r) => s + Number(r.tyfcbValue), 0);
  const totalVis = latest.reduce((s, r) => s + r.visitorsInvited, 0);

  slides["slide_83_121_this_week"] = {
    stats: [{ value: String(total121), label: "Total 1-2-1s" }],
  };
  slides["slide_84_referrals_this_week"] = {
    stats: [{ value: String(totalRef), label: "Total Referrals" }],
  };
  slides["slide_85_tyfcb_this_week"] = {
    stats: [{ value: inr(totalTyfcb), label: "Total TYFCB" }],
  };
  slides["slide_86_visitors_this_week"] = {
    stats: [{ value: String(totalVis), label: "Total Visitors" }],
  };
}
```

Also remove the `loadWeeklyTotals` helper from the previous refactor (it's now replaced). Delete the MonthlyScore-based sums for these 4 slides.

### Step 3: Verify

- `npx tsc --noEmit` → exit 0
- Local: generate PPT, spot-check slide 83/84/85/86 values against `SELECT SUM(referralsGiven), SUM(oneToOnes), SUM(visitorsInvited), SUM(tyfcbValue) FROM "RawActivityData" WHERE chapterId=? AND reportType='SLIPS_AUDIT' AND <latest-keying>` on prod DB.
- Slide 85 must format as `₹1,25,000` style.
- Slides 83/84 must show only ONE stat box (no "Per Member").

### Step 4: Commit

```bash
git add src/lib/ppt/generators/rules-based.ts
git commit -m "feat(ppt): weekly stats source from latest SLIPS_AUDIT, drop per-member stat"
```

---

## Task 5: Champions expansion — 4 auto-generated category slides

**Why:** Per decision #3, replace the 2-card champion slide with up to 4 auto-expanded category slides. Source = PALMS prev month. ACTIVE only. Skip-if-top-is-0. Ties: show all tied members.

**Files:**
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Fetch the dataset

Replace the existing "Champions of the Month" block with:

```ts
const prevMonth = previousCalendarMonth();

const champRows = await prisma.rawActivityData.findMany({
  where: {
    chapterId,
    reportType: "MONTHLY",
    reportMonth: prevMonth,
    member: { status: "ACTIVE" },
  },
  select: {
    memberId: true,
    referralsGiven: true,
    oneToOnes: true,
    visitorsInvited: true,
    tyfcbValue: true,
    member: {
      select: {
        firstName: true, lastName: true, company: true, category: true,
        profile: {
          select: {
            memberPhotoUrl: true, companyName: true, presentingCategory: true,
            bniCategory: true, displayFirstName: true, displayLastName: true,
          },
        },
      },
    },
  },
});
```

### Step 2: Build the 4 category cards

```ts
import { topByMetric } from "../rules/top-by-metric";

const inr = /* reuse from Task 4 */;

const categories: Array<{ label: string; value: (r: typeof champRows[number]) => number; format: (n: number) => string }> = [
  { label: "Most Referrals", value: (r) => r.referralsGiven, format: (n) => String(n) },
  { label: "Most 1-2-1s", value: (r) => r.oneToOnes, format: (n) => String(n) },
  { label: "Most Visitors", value: (r) => r.visitorsInvited, format: (n) => String(n) },
  { label: "Most TYFCB", value: (r) => Number(r.tyfcbValue), format: inr },
];

const championCards: Record<string, unknown>[] = [];
for (const cat of categories) {
  const top = topByMetric(champRows.map((r) => ({ memberId: r.memberId, value: cat.value(r), member: r.member })));
  if (top.length === 0) continue; // skip empty

  // See [Q-C]: if champion template supports per-card `people` array, use that for ties.
  // If it only supports a single name, fall back to "A & B" in the `name` field.
  const names = top.map((t) => `${t.member.firstName} ${t.member.lastName}`).join(" & ");
  const firstWinner = top[0];
  championCards.push({
    name: names,
    achievement: cat.label,
    value: cat.format(top[0].value),
    photo: resolvePhotoPath(firstWinner.member.profile?.memberPhotoUrl),
    company: companySubtitle(firstWinner.member),
  });
}

if (championCards.length > 0) {
  slides["slide_37_champions"] = { _cards: championCards };
}
```

### Step 3: Verify Python champion template handles ties ([Q-C])

Read [ppt-service/templates_person.py](ppt-service/templates_person.py) `build_champion_slide`. Confirm whether the "A & B" name-join renders correctly with a long combined name, or if the template truncates / wraps poorly. If the template needs a change, **STOP and flag to user** — don't modify Python in this branch.

### Step 4: Verify runtime

- `npx tsc --noEmit` → exit 0
- Generate local PPT:
  - If no PALMS rows exist for prev month → zero champion slides (whole section absent).
  - If one category has all zeroes → that category's slide absent, others present.
  - If a tie exists for a category → slide shows both names.

### Step 5: Commit

```bash
git add src/lib/ppt/generators/rules-based.ts
git commit -m "feat(ppt): expand champions to 4 auto-generated PALMS-based categories"
```

---

## Task 6: Sync Slide Health counts for the new data sources

**Why:** `src/lib/ppt/rules-based-counts.ts` still computes counts from `MonthlyScore` for slide_37/58/83–86. After Tasks 3-5 land, those slides are driven by PALMS/SLIPS_AUDIT instead, so the health diagnostic will silently disagree with the generator output. Keep them in sync.

**Files:**
- Modify: `src/lib/ppt/rules-based-counts.ts`
- Modify: `src/lib/ppt/slide-health.mjs` — extend `RULES_BASED_MAP` for the 4 new champion sub-slides (if their slideIds are stable) OR decide to leave them aggregated under `slide_37_champions`
- Modify: `tests/unit/slide-health.test.mjs` — add coverage for the new source-based assertions

### Step 1: Rework `loadRulesBasedCounts` to match the generator's new sources

- `champions` → count PALMS rows for `previousCalendarMonth()` with ACTIVE members (or number of categories with a non-zero winner — pick whichever semantic matches the UI expectation and document it in a comment).
- Add `referralsLastMonth`, `oneToOnesThisWeek`, `referralsThisWeek`, `tyfcbThisWeek`, `visitorsThisWeek` if individually useful, OR roll up to a single "has weekly source" flag.
- Remove the MonthlyScore-based champion count.

### Step 2: Verify

- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/slide-health.test.mjs` → all pass
- Hit `/api/ppt/slide-health` locally; confirm the new counts reflect the PALMS/SLIPS_AUDIT sources.

### Step 3: Commit

```bash
git add src/lib/ppt/rules-based-counts.ts src/lib/ppt/slide-health.mjs tests/unit/slide-health.test.mjs
git commit -m "feat(ppt): align slide-health counts with new PALMS/SLIPS_AUDIT sources"
```

---

## Task 7: Final verification + push workflow

### Step 1: Full suite

In parallel:
- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/` → all pass
- `npx next build` → exit 0

### Step 2: Local PPT full-deck spot-check

Start dev, generate PPT, verify:

- ✅ `slide_37_champions` — 0–4 slides depending on data; no Highest Score card; INR format on TYFCB.
- ✅ `slide_58_referral_last_month` — number matches `SELECT SUM(referralsGiven) FROM RawActivityData WHERE reportType='MONTHLY' AND reportMonth=<prev>` for ACTIVE members.
- ✅ `slide_83–86` — sourced from latest SLIPS_AUDIT per member; 83/84 show ONE box; 85 shows `₹` formatted; 86 shows integer.
- ✅ `slide_46`, `slide_66`, `slide_87`, `slide_53–57`, `slide_18`, `slide_21`, `slide_21b` — UNCHANGED from main.

### Step 3: Report back to user

Share the numbers and any skipped slides. **Do NOT push, do NOT create MR until user explicit approval.**

### Step 4: Upon approval — deploy per standard workflow

1. `git push gitlab feat/ppt-rules-data-sources`
2. Create MR via curl/gh
3. Set auto-merge when pipeline succeeds
4. `curl -s https://kronos.letsdoitsmartly.com/api/health`
5. Hit the PPT auto-generate endpoint in prod, spot-check 58/83-86/37 against prod data.

---

## Files changed summary

**Created (6):**
- `src/lib/ppt/rules/top-by-metric.mjs`
- `src/lib/ppt/rules/top-by-metric.ts`
- `src/lib/ppt/rules/previous-calendar-month.mjs`
- `src/lib/ppt/rules/previous-calendar-month.ts`
- `tests/unit/top-by-metric.test.mjs`
- `tests/unit/previous-calendar-month.test.mjs`

**Modified (3):**
- `src/lib/ppt/generators/rules-based.ts` — replace slide_37, slide_58, slide_83–86 blocks; delete `loadWeeklyTotals`; add PALMS + SLIPS_AUDIT queries + 4-category champion loop
- `src/lib/ppt/rules-based-counts.ts` — sync counts to the new PALMS/SLIPS_AUDIT sources (Task 6)
- `src/lib/ppt/slide-health.mjs` + `tests/unit/slide-health.test.mjs` — extend status map + tests to cover new source-backed counts (Task 6)

**No schema migration. No Python changes (unless Task 5 Step 3 flags otherwise). No catalog changes.**

---

## Open items for user to confirm before/during execution

- **[Q-A]** Keep slide_58's "Active Members" second stat box? (Plan default: yes, unchanged.)
- **[Q-B]** SLIPS_AUDIT weekly-key finding from Task 0 Step 3 — the actual query shape in Task 4 depends on this.
- **[Q-C]** Champion template tied-name rendering — confirm "A & B" works visually, else escalate.

---

## Post-merge — future plans (not this branch)

- **Champions expansion Phase 2**: more categories (Best Attendance from PALMS `attendanceCount/totalMeetings`, CEU leader, etc.) — discuss as new brainstorm.
- **Manual VP input UI** for the other DATA_DRIVEN slides (53–57, 28/29, 50, 87, 88–92) — separate plan.
- **Topics 4–6** from original brainstorm: configurable club tiers, new rule slides, rule transparency UI.
