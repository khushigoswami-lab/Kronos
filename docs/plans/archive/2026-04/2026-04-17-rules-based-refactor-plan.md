# Rules-Based Slides Classification & Relocation Refactor

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

> **Audit note (2026-04-17, post-health-branch):** The concurrent `feat/ppt-slide-health-exclusivity` branch merged the following that this plan must build on top of:
> - `RoleSlideMapping.slideTemplateKey` column DROPPED; `slideId` is now `@unique` (Prisma schema already updated).
> - The `slide-template-lookup.{mjs,ts}` helper was created then REMOVED in commit `fd333f6` — the final design uses `SLIDE_SPEC_MAP` directly from `@/lib/ppt-slides`. This plan should reference `SLIDE_SPEC_MAP` (NOT a lookup wrapper).
> - `src/lib/ppt/rules-based-counts.ts` EXISTS with the shape documented in Task 8 (latestMonth / champions / greenSmiley / clubTierMembers / clubTierNote). Task 8 extends it rather than creating it.
> - `/api/ppt/slide-health` endpoint EXISTS (commit `16a3526`). Task 8 updates will flow through to it automatically.
> - Designation generator already reads `templateKey` from `SLIDE_SPEC_MAP` (commit `c831378`) — no overlap with this plan.
> - `slide_66_referrals_testimonials` templateKey was NOT fixed by the concurrent branch (verified still `title_only` on line 153 of `src/lib/ppt-slides.ts`); Task 4 Edit 3 is still required.

**Goal:** Align the PPT slide catalog and generator code so that `RULES_BASED` (auto-derived from DB data) and `DATA_DRIVEN` (VP manual input) classifications reflect actual behaviour; implement the missing `slide_21b_5_consecutive_months` slide; fix one catalog bug on `slide_66`.

**Architecture:** Single Next.js branch `feat/ppt-rules-classification-refactor` off `main` (branched AFTER the concurrent health/exclusivity work merges). Extract one pure helper (`consecutive-green-members`) with TDD, refactor the existing green-smiley generator to use it, add the new 5-month variant using the same helper, then flip catalog classifications and move 7 auto-generated slides from `data-driven.ts` to `rules-based.ts` with zero behaviour change.

**Tech Stack:** Next.js 16, Prisma 5.22, PostgreSQL 15, TypeScript, `.mjs` + `.ts` dual-module pattern for unit-testable helpers. Tests: `node:test` + `.mjs` files under `tests/unit/`.

**Scope hard limits:**
- No change to any DATA_DRIVEN slide's rendering behaviour.
- No removal of existing auto-compute for `slide_53–57` or `slide_87` (that's a separate "manual VP input UI" initiative — NOT this plan).
- No Python (`ppt-service/`) changes.
- No schema migration.
- No Champions expansion / configurable thresholds / new rule slides / transparency UI — those are explicit follow-ups.

**Decisions captured in the brainstorming session (2026-04-17):**

1. `slide_65b_member_i_haves` — already deleted from prod DB; also remove from TS catalog here.
2. Catalog flips: `slide_21b_5_consecutive_months` and `slide_66_referrals_testimonials` → `RULES_BASED`.
3. Relocate auto generators: slides `46, 58, 66, 83, 84, 85, 86` move from `data-driven.ts` → `rules-based.ts`. Zero behaviour change.
4. Implement `slide_21b` as "GREEN in 5 consecutive *previous* months, empty-skip" via shared `consecutive-green-members` helper.
5. `slide_66` keeps its 3 stat boxes (referrals / 1-2-1s / CEUs) — behaviour unchanged.
6. Fix catalog bug: `slide_66` templateKey `title_only` → `referrals_testimonials`.
7. Currently-auto `slide_53–57` + `slide_87` stay as-is in `data-driven.ts` until manual-input UI is built (future work).
8. Branch name `feat/ppt-rules-classification-refactor`; wait for concurrent health/exclusivity to merge first.
9. TDD for pure rule logic. Verification gate: `npx tsc --noEmit` + `npm test` + `npx next build` + local `npm run dev` spot-check.
10. Topics 3–6 (Champions / config / new slides / transparency) deferred.

---

## Pre-flight

### Task 0: Branch + baseline verification

**Step 1: Confirm concurrent work has merged**

Run:
```bash
cd d:/Projects/GoGreen
git fetch origin
git log origin/main --oneline -20
```
Expected: commit mentioning `ppt-slide-health` / template-divergence / exclusivity is present on `main`. If NOT, STOP and wait — do not start this refactor on top of unmerged work.

**Step 2: Create branch from updated main**

```bash
git checkout main
git pull
git checkout -b feat/ppt-rules-classification-refactor
```

**Step 3: Verify baseline (all three pass before we touch anything)**

Run in parallel:
- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/*.test.mjs` → all PASS, `# fail 0` (should cover at least: `resolve-category-subtitle`, `slide-health`, `designation-slide-validation`, `distribute-evenly`, `find-duplicate-assignments`, `resolve-role-subtitle`, `sort-roles-for-manage`, `summarize-assignments`, `title-case-name`)
- `npx next build` → exit 0 (may take 60s)

If any fails on `main`, STOP — investigate; do not start on a broken baseline.

**Step 4: Capture a prod PPT sample for later comparison**

```bash
curl -s -o /tmp/ppt-before.pptx https://kronos.letsdoitsmartly.com/api/ppt/auto-generate -X POST
ls -la /tmp/ppt-before.pptx
```
Expected: file exists, >50KB. Keep this for visual diff after Task 9.

---

## Task 1: Extract pure `consecutive-green-members` helper (TDD)

**Why:** the existing green-smiley rule in [rules-based.ts:97-145](src/lib/ppt/generators/rules-based.ts#L97-L145) encodes "member has `colorStatus === 'GREEN'` in N consecutive previous months". `slide_21b` needs the same shape with N=5. Extract the pure grouping/filter logic so both can share it and we can unit-test it.

**Files:**
- Create: `src/lib/ppt/rules/consecutive-green-members.mjs` — pure logic
- Create: `src/lib/ppt/rules/consecutive-green-members.ts` — typed re-export
- Create: `tests/unit/consecutive-green-members.test.mjs` — node:test

### Step 1: Write the failing tests

Create `tests/unit/consecutive-green-members.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { filterConsecutiveGreenMembers } from "../../src/lib/ppt/rules/consecutive-green-members.mjs";

const row = (memberId, totalScore, firstName = "A", lastName = "B") => ({
  memberId,
  totalScore,
  member: { firstName, lastName },
});

test("returns members appearing exactly requiredCount times", () => {
  const rows = [
    row("m1", 10), row("m1", 12), row("m1", 14), // m1: 3
    row("m2", 5), row("m2", 6),                   // m2: 2 (excluded)
    row("m3", 20), row("m3", 21), row("m3", 22),  // m3: 3
  ];
  const result = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((r) => r.memberId).sort(), ["m1", "m3"]);
});

test("excludes members appearing more or fewer than requiredCount times", () => {
  const rows = [
    row("m1", 10), row("m1", 12),                // 2
    row("m2", 5), row("m2", 6), row("m2", 7), row("m2", 8), // 4
  ];
  assert.deepEqual(filterConsecutiveGreenMembers(rows, 3), []);
});

test("output is sorted by max totalScore descending", () => {
  const rows = [
    row("low", 1), row("low", 2), row("low", 3),
    row("high", 50), row("high", 60), row("high", 70),
    row("mid", 20), row("mid", 30), row("mid", 25),
  ];
  const result = filterConsecutiveGreenMembers(rows, 3);
  assert.deepEqual(result.map((r) => r.memberId), ["high", "mid", "low"]);
});

test("maxScore reflects the member's highest totalScore across the window", () => {
  const rows = [row("m1", 5), row("m1", 50), row("m1", 12)];
  const [only] = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(only.maxScore, 50);
});

test("preserves the member object from the first row seen", () => {
  const rows = [
    row("m1", 10, "Alice", "A"),
    row("m1", 12, "Alice", "A"),
    row("m1", 14, "Alice", "A"),
  ];
  const [only] = filterConsecutiveGreenMembers(rows, 3);
  assert.equal(only.member.firstName, "Alice");
});

test("empty input returns empty array", () => {
  assert.deepEqual(filterConsecutiveGreenMembers([], 3), []);
});

test("requiredCount of 0 returns empty array (guard against misuse)", () => {
  const rows = [row("m1", 10)];
  assert.deepEqual(filterConsecutiveGreenMembers(rows, 0), []);
});

test("works with requiredCount=5 (the slide_21b case)", () => {
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push(row("m1", i * 10));
  for (let i = 0; i < 4; i++) rows.push(row("m2", i * 10)); // only 4 — excluded
  const result = filterConsecutiveGreenMembers(rows, 5);
  assert.deepEqual(result.map((r) => r.memberId), ["m1"]);
});
```

### Step 2: Run tests; confirm FAIL

Run: `node --test tests/unit/consecutive-green-members.test.mjs`
Expected: FAIL — `Cannot find module …consecutive-green-members.mjs`.

### Step 3: Implement the pure helper

Create `src/lib/ppt/rules/consecutive-green-members.mjs`:

```js
/**
 * Filter a flat list of monthly GREEN score rows down to the members whose
 * GREEN streak length equals `requiredCount`. Returns them sorted by their
 * highest totalScore across the window, descending.
 *
 * Caller is responsible for sourcing rows: one row per (member, month) where
 * colorStatus === 'GREEN' within the target month window. This function
 * makes no DB calls.
 */
export function filterConsecutiveGreenMembers(rows, requiredCount) {
  if (requiredCount <= 0) return [];
  const counts = new Map();
  for (const r of rows) {
    const entry = counts.get(r.memberId) ?? { count: 0, maxScore: 0, member: r.member };
    entry.count += 1;
    if (r.totalScore > entry.maxScore) entry.maxScore = r.totalScore;
    counts.set(r.memberId, entry);
  }
  const out = [];
  for (const [memberId, v] of counts.entries()) {
    if (v.count === requiredCount) {
      out.push({ memberId, member: v.member, maxScore: v.maxScore });
    }
  }
  out.sort((a, b) => b.maxScore - a.maxScore);
  return out;
}
```

### Step 4: Create the TS re-export

Create `src/lib/ppt/rules/consecutive-green-members.ts`:

```ts
import { filterConsecutiveGreenMembers as _filter } from "./consecutive-green-members.mjs";

export interface GreenRow<M> {
  memberId: string;
  totalScore: number;
  member: M;
}

export interface GreenResult<M> {
  memberId: string;
  member: M;
  maxScore: number;
}

export function filterConsecutiveGreenMembers<M>(
  rows: GreenRow<M>[],
  requiredCount: number
): GreenResult<M>[] {
  return _filter(rows, requiredCount) as GreenResult<M>[];
}
```

### Step 5: Run tests; confirm PASS

Run: `node --test tests/unit/consecutive-green-members.test.mjs`
Expected: all 8 tests pass, `# fail 0`.

### Step 6: Verify TS compiles

Run: `npx tsc --noEmit`
Expected: exit 0.

### Step 7: Commit

```bash
git add src/lib/ppt/rules/consecutive-green-members.mjs src/lib/ppt/rules/consecutive-green-members.ts tests/unit/consecutive-green-members.test.mjs
git commit -m "feat(ppt): extract consecutive-green-members pure helper with tests"
```

---

## Task 2: Refactor existing `slide_21_green_smiley` to use the helper

**Why:** prove the helper is behaviour-equivalent to the inline logic before we add a second caller. No behaviour change for this slide.

**Files:**
- Modify: `src/lib/ppt/generators/rules-based.ts` (replace lines ~97-145)

### Step 1: Replace the inline logic

In [rules-based.ts:97-145](src/lib/ppt/generators/rules-based.ts#L97-L145), replace the "Green Smiley Members" block with:

```ts
  // ── Green Smiley Members — GREEN in 3 consecutive months EXCLUDING current month ──
  await buildConsecutiveGreenSlide(slides, chapterId, latestMonth.month, {
    slideKey: "slide_21_green_smiley",
    requiredMonths: 3,
  });
```

Then add this helper function at the bottom of the file:

```ts
async function buildConsecutiveGreenSlide(
  slides: Record<string, SlideData>,
  chapterId: string,
  currentMonth: string,
  opts: { slideKey: string; requiredMonths: number }
): Promise<void> {
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { lt: currentMonth } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
    take: opts.requiredMonths,
  });
  if (previousMonths.length !== opts.requiredMonths) return;

  const monthList = previousMonths.map((m) => m.month);
  const greenRows = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { in: monthList }, colorStatus: "GREEN" },
    select: {
      memberId: true,
      totalScore: true,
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

  const qualifying = filterConsecutiveGreenMembers(
    greenRows.map((r) => ({
      memberId: r.memberId,
      totalScore: r.totalScore,
      member: r.member,
    })),
    opts.requiredMonths
  );
  if (qualifying.length === 0) return;

  slides[opts.slideKey] = {
    people: qualifying.map((q) => ({
      name: `${q.member.firstName} ${q.member.lastName}`,
      role: companySubtitle(q.member),
      photo: resolvePhotoPath(q.member.profile?.memberPhotoUrl),
    })),
  };
}
```

Add the import at the top of the file (beside the existing imports):

```ts
import { filterConsecutiveGreenMembers } from "../rules/consecutive-green-members";
```

### Step 2: Verify TS compiles

Run: `npx tsc --noEmit`
Expected: exit 0.

### Step 3: Verify behaviour manually against prod data

```bash
npm run dev &
sleep 8
curl -s -o /tmp/ppt-after-task2.pptx http://localhost:3000/api/ppt/auto-generate -X POST
ls -la /tmp/ppt-after-task2.pptx
```

Open the PPTX; locate the "Green Smiley Members" slide. Compared to the `/tmp/ppt-before.pptx` baseline from Task 0, **the member list must be identical**. If a member is missing or added, the helper has diverged from the old logic — investigate before continuing.

Kill the dev server.

### Step 4: Commit

```bash
git add src/lib/ppt/generators/rules-based.ts
git commit -m "refactor(ppt): slide_21 uses consecutive-green-members helper"
```

---

## Task 3: Implement `slide_21b_5_consecutive_months`

**Why:** the slide is in the catalog but was never generated. Now that the helper exists, one line enables it.

**Files:**
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Add the second call

After the existing `buildConsecutiveGreenSlide(..., requiredMonths: 3)` line added in Task 2, add:

```ts
  // ── 5 Consecutive Green Months — same rule, threshold=5 ──
  await buildConsecutiveGreenSlide(slides, chapterId, latestMonth.month, {
    slideKey: "slide_21b_5_consecutive_months",
    requiredMonths: 5,
  });
```

### Step 2: Verify TS compiles

Run: `npx tsc --noEmit`
Expected: exit 0.

### Step 3: Verify runtime

Start dev server, generate PPT, confirm either:
- The slide renders with members who meet the 5-month rule, OR
- The slide is absent from the deck (fewer than 5 prior months in the DB, or no qualifying members)

Both are valid — `slide_21b` is expected to follow the empty-skip pattern.

### Step 4: Commit

```bash
git add src/lib/ppt/generators/rules-based.ts
git commit -m "feat(ppt): implement slide_21b_5_consecutive_months via shared helper"
```

---

## Task 4: Catalog changes — 3 edits + 1 integrity test

**Files:**
- Modify: `src/lib/ppt-slides.ts` (4 changes)
- Create: `tests/unit/slide-catalog-integrity.test.mjs`

### Step 1: Write the catalog integrity test (will fail until catalog is fixed)

Create `tests/unit/slide-catalog-integrity.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

test("slide_65b_member_i_haves is removed from catalog", () => {
  assert.equal(SLIDE_SPEC_MAP.has("slide_65b_member_i_haves"), false);
});

test("slide_21b_5_consecutive_months is RULES_BASED", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_21b_5_consecutive_months");
  assert.ok(spec, "slide_21b must exist in catalog");
  assert.equal(spec.type, "RULES_BASED");
});

test("slide_66_referrals_testimonials is RULES_BASED with templateKey 'referrals_testimonials'", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_66_referrals_testimonials");
  assert.ok(spec);
  assert.equal(spec.type, "RULES_BASED");
  assert.equal(spec.templateKey, "referrals_testimonials");
});

test("all weekly-stat RULES_BASED slides still present", () => {
  for (const id of [
    "slide_46_weekly_presentation",
    "slide_58_referral_last_month",
    "slide_83_121_this_week",
    "slide_84_referrals_this_week",
    "slide_85_tyfcb_this_week",
    "slide_86_visitors_this_week",
  ]) {
    const spec = SLIDE_SPEC_MAP.get(id);
    assert.ok(spec, `${id} missing from catalog`);
    assert.equal(spec.type, "RULES_BASED", `${id} should be RULES_BASED`);
  }
});

test("no slide has duplicate id", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});
```

Note: `SLIDE_CATALOG` is a TS file. `node:test` supports importing `.ts` natively in Node 22+. If the `.ts` import fails in your Node version, run the test via `node --loader ts-node/esm` or add a `.mjs` mirror of the catalog. Verify Node version with `node --version` — project requires ≥22 per [package.json](package.json).

### Step 2: Run test; confirm FAIL

Run: `node --test tests/unit/slide-catalog-integrity.test.mjs`
Expected: FAIL on the 3 classification/template assertions and the `slide_65b` assertion.

### Step 3: Fix catalog — 4 surgical edits

In [ppt-slides.ts](src/lib/ppt-slides.ts):

**Edit 1 — remove `slide_65b_member_i_haves` line entirely.** Currently at line 152:
```ts
  { id: "slide_65b_member_i_haves", label: "Member I Haves", type: "RULES_BASED", section: "Referrals & Testimonials", templateKey: "grid" },
```
Delete this line.

**Edit 2 — flip `slide_21b_5_consecutive_months` type.** Currently at line 61:
```ts
  { id: "slide_21b_5_consecutive_months", label: "5 Consecutive Green Months", type: "DATA_DRIVEN", section: "Clubs & Recognition", templateKey: "grid" },
```
Change `type: "DATA_DRIVEN"` → `type: "RULES_BASED"`.

**Edit 3 — flip `slide_66_referrals_testimonials` type AND fix templateKey.** Currently at line 153:
```ts
  { id: "slide_66_referrals_testimonials", label: "Referrals & Testimonials", type: "DATA_DRIVEN", section: "Referrals & Testimonials", templateKey: "title_only" },
```
Change `type: "DATA_DRIVEN"` → `type: "RULES_BASED"` AND `templateKey: "title_only"` → `templateKey: "referrals_testimonials"`.

### Step 4: Run tests; confirm PASS

Run: `node --test tests/unit/slide-catalog-integrity.test.mjs`
Expected: all pass.

Also re-run:
- `npx tsc --noEmit` → exit 0

### Step 5: Commit

```bash
git add src/lib/ppt-slides.ts tests/unit/slide-catalog-integrity.test.mjs
git commit -m "refactor(ppt): align catalog types + remove slide_65b + fix slide_66 templateKey"
```

---

## Task 5: Relocate `slide_46_weekly_presentation` from `data-driven.ts` → `rules-based.ts`

**Why:** it's auto-derived (seating order + members), so it belongs in `rules-based.ts` per the agreed classification. Zero behaviour change.

**Files:**
- Modify: `src/lib/ppt/generators/data-driven.ts`
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Move the generator

**Block to move** (re-verify current line range with `grep -n 'Weekly Presentation slides\|slide_46_weekly_presentation\|Referrals & Testimonials' src/lib/ppt/generators/data-driven.ts` before cutting; as of audit these are at lines 25 / 75 / 77):

Cut [data-driven.ts ~lines 25-75](src/lib/ppt/generators/data-driven.ts) — the "Weekly Presentation slides" block: starts at the `// ── Weekly Presentation slides ──` comment, includes the `seatingOrder` + `weeklyMemberNames` resolution, and ends at the line `slides["slide_46_weekly_presentation"] = { _cards: weeklyCards };`. **Important:** this block is currently nested inside `if (weeklyMemberNames.length > 0) {` (opens ~line 51, closes ~line 134 AFTER the slide_66 block). When relocating, wrap the weekly-cards loop in its own `if (weeklyMemberNames.length > 0)` guard in `rules-based.ts` — do NOT carry the outer `if` brace structure verbatim, because slide_66 currently shares the same `if` body and moves separately in Task 6.

Also cut the `loadSeatingOrder` helper at [data-driven.ts ~lines 223-236](src/lib/ppt/generators/data-driven.ts) (module-level async function at the bottom of the file).

Paste both into `src/lib/ppt/generators/rules-based.ts` (inside `buildRulesBasedSlides` for the slide-46 block; as a module-level `async function` for `loadSeatingOrder`).

Also move the imports `MemberForSlide`, `fullName`, `normalizeName` from `data-driven.ts`'s top to `rules-based.ts`'s top (merge with the existing import from `../types`). Keep `resolveCategorySubtitle` import in both places only if still used.

**Signature change:** the slide_46 block needs `members`, `body.weeklyMembers`, and `body.meetingDate`. Extend `buildRulesBasedSlides`' signature to accept these:

```ts
export async function buildRulesBasedSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  members: MemberForSlide[],
  body: { meetingDate?: string; weeklyMembers?: string[] }
): Promise<void> {
```

Remove the `slide_01_welcome` line from `data-driven.ts` — wait, that one STAYS in data-driven.ts (it's DATA_DRIVEN under the new scheme: VP picks the date). Only `slide_46` moves.

### Step 2: Update the caller

Find `buildRulesBasedSlides` and `buildDataDrivenSlides` call sites:

```bash
git grep -n "buildRulesBasedSlides\|buildDataDrivenSlides" src/
```

Both are called from the PPT auto-generate route. Currently at [src/app/api/ppt/auto-generate/route.ts:246-249](src/app/api/ppt/auto-generate/route.ts#L246-L249):

```ts
// 2. Rules-based slides (champions, green smiley, clubs)
await buildRulesBasedSlides(slides, chapterId);

// 3. Data-driven slides (welcome, weekly presentation, referrals, stats)
await buildDataDrivenSlides(slides, members as MemberForSlide[], body, chapterId);
```

Update the `buildRulesBasedSlides` call to pass the new args (order: rules-based still runs BEFORE data-driven so that any downstream weekly-member ordering is established first):

```ts
await buildRulesBasedSlides(slides, chapterId, members as MemberForSlide[], body);
await buildDataDrivenSlides(slides, members as MemberForSlide[], body, chapterId);
```

`buildDataDrivenSlides` is untouched in its signature; it just no longer produces `slide_46`.

### Step 3: Export `weeklyMemberNames` for Task 6

`slide_66` (Task 6) and `slide_46` share the same ordered member list. Both are now in `rules-based.ts`. Refactor so the ordering is computed once and reused — e.g., extract a helper `resolveWeeklyMemberOrder(members, body, seatingOrder): string[]` at module level, call it once in `buildRulesBasedSlides`, use the returned array for both slides.

### Step 4: Verify

- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/` → all pass
- Generate a PPT locally; slide_46 must render IDENTICALLY to baseline (`/tmp/ppt-before.pptx`).

### Step 5: Commit

```bash
git add src/lib/ppt/generators/data-driven.ts src/lib/ppt/generators/rules-based.ts
# (and the route file if the call site changed)
git commit -m "refactor(ppt): relocate slide_46 weekly presentation to rules-based generator"
```

---

## Task 6: Relocate `slide_66_referrals_testimonials` from `data-driven.ts` → `rules-based.ts`

**Why:** auto-derived cycle (seating order + slipsDraft aggregates). Behaviour unchanged — three stat boxes STAY.

**Files:**
- Modify: `src/lib/ppt/generators/data-driven.ts`
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Move the generator block

Cut [data-driven.ts:77-134](src/lib/ppt/generators/data-driven.ts#L77-L134) — the "Referrals & Testimonials (15s timer + slips data)" block, which contains the `latestRaw` fetch, `slipsMap` build, and the `rtCards` + `slides["slide_66_referrals_testimonials"] = ...` assignment.

Paste into `buildRulesBasedSlides`, using the `weeklyMemberNames` variable produced by the helper extracted in Task 5 Step 3.

### Step 2: Verify

- `npx tsc --noEmit` → exit 0
- Generate a local PPT; slide_66 must render with all 3 stat boxes + same seating order as slide_46. Compare to baseline — must be identical.

### Step 3: Commit

```bash
git add src/lib/ppt/generators/data-driven.ts src/lib/ppt/generators/rules-based.ts
git commit -m "refactor(ppt): relocate slide_66 referrals & testimonials to rules-based generator"
```

---

## Task 7: Relocate weekly-stat sums (`slide_58` + `slide_83–86`) from `data-driven.ts` → `rules-based.ts`

**Why:** pure SUM aggregations — auto-derived. `slide_53–57` and `slide_87` STAY in `data-driven.ts` because you've marked them as future-manual (even though code still auto-computes them for now).

**Files:**
- Modify: `src/lib/ppt/generators/data-driven.ts`
- Modify: `src/lib/ppt/generators/rules-based.ts`

### Step 1: Split `buildStatsSlides`

In [data-driven.ts:140-220](src/lib/ppt/generators/data-driven.ts#L140-L220) currently all 10 slide writes live inside `buildStatsSlides`. Split into two functions:

**`buildStatsSlides` (stays in data-driven.ts) — keeps only:**
- `slide_53_referral_stats`
- `slide_54_tyfcb_stats`
- `slide_55_avg_value_referral` (if present — check line)
- `slide_56_avg_3month_referrals` (if present)
- `slide_57_total_visitors`
- `slide_87_membership_this_week`

**Extract the shared "compute totals" block** (lines ~144-165 — `latestMonth`, `allScores`, `activeScores`, `total`, `totalRef`, `totalTyfcb`, `totalVis`, `total121`, `greenCt`, `totalSp`) into a helper since both functions need the same derived values:

```ts
// In rules-based.ts (or a shared internal module)
async function loadWeeklyTotals(): Promise<null | {
  total: number; totalRef: number; totalTyfcb: number;
  totalVis: number; total121: number;
}> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" }, select: { month: true },
  });
  if (!latestMonth) return null;
  const allScores = await prisma.monthlyScore.findMany({
    where: { month: latestMonth.month },
    include: { member: { select: { status: true } } },
  });
  const active = allScores.filter((s) => s.member.status === "ACTIVE");
  if (active.length === 0) return null;
  return {
    total: active.length,
    totalRef: active.reduce((sum, s) => sum + Number(s.referralsPerWeek || 0), 0),
    totalTyfcb: active.reduce((sum, s) => sum + Number(s.tyfcbRatio || 0), 0),
    totalVis: active.reduce((sum, s) => sum + (s.visitorCount || 0), 0),
    total121: active.reduce((sum, s) => sum + Number(s.oneToOnePerWeek || 0), 0),
  };
}
```

Then in `buildRulesBasedSlides` add:

```ts
const totals = await loadWeeklyTotals();
if (totals) {
  const { total, totalRef, totalTyfcb, totalVis, total121 } = totals;
  slides["slide_58_referral_last_month"] = {
    stats: [
      { value: totalRef.toFixed(0), label: "Referrals Passed" },
      { value: String(total), label: "Active Members" },
    ],
  };
  slides["slide_83_121_this_week"] = {
    stats: [
      { value: total121.toFixed(0), label: "Total 1-2-1s" },
      { value: (total121 / total).toFixed(1), label: "Per Member" },
    ],
  };
  slides["slide_84_referrals_this_week"] = {
    stats: [
      { value: totalRef.toFixed(0), label: "Total Referrals" },
      { value: (totalRef / total).toFixed(1), label: "Per Member" },
    ],
  };
  slides["slide_85_tyfcb_this_week"] = {
    stats: [{ value: totalTyfcb.toFixed(0), label: "Total TYFCB" }],
  };
  slides["slide_86_visitors_this_week"] = {
    stats: [{ value: String(totalVis), label: "Total Visitors" }],
  };
}
```

**Note on DRY violation:** both `loadWeeklyTotals` (rules-based) and `buildStatsSlides` (data-driven) will each fetch `MonthlyScore` for the latest month separately — that's two DB round-trips for the same data. Acceptable for now. If noticeable, consolidate later (separate refactor).

### Step 2: Verify

- `npx tsc --noEmit` → exit 0
- Generate a local PPT; all 10 previously-in-`buildStatsSlides` slides must render identically to baseline.
- Spot-check: stats values for slide_53 and slide_83 must show the SAME numbers they did before (since both read from the same underlying `active` members list).

### Step 3: Commit

```bash
git add src/lib/ppt/generators/data-driven.ts src/lib/ppt/generators/rules-based.ts
git commit -m "refactor(ppt): relocate slide_58 and weekly-stat sums to rules-based generator"
```

---

## Task 8: Health diagnostic coverage for `slide_21b`

**Why:** existing [rules-based-counts.ts](src/lib/ppt/rules-based-counts.ts) reports `latestMonth`, `champions`, `greenSmiley`, `clubTierMembers`, `clubTierNote`. Now that `slide_21b` exists and can legitimately be empty, add a count for it so the Slide Health report can explain "empty because 0 members qualify".

**Files:**
- Modify: `src/lib/ppt/rules-based-counts.ts`
- Modify: `src/lib/ppt/slide-health.mjs` — add a `RULES_BASED_MAP` entry so the new count drives `computeSlideStatus` for `slide_21b`
- Modify: `tests/unit/slide-health.test.mjs` — add a case for `slide_21b` with 0 / non-zero `fiveConsecutiveGreen`

### Step 1: Extend `RulesBasedCounts`

Add field (keep existing five lines; insert as the fifth count):
```ts
fiveConsecutiveGreen: number; // slide_21b_5_consecutive_months
```

Also return it from both the "no monthly score data" early-return branch (value `0`) and the main return — keep parity with the other count fields.

### Step 2: Refactor to reuse the helper

Replace the inline greenSmiley logic in `rules-based-counts.ts` with a call to `filterConsecutiveGreenMembers`:

```ts
import { filterConsecutiveGreenMembers } from "./rules/consecutive-green-members";

// Inside loadRulesBasedCounts, after fetching `previousMonths` (3):
const greenSmiley = countConsecutiveGreen(chapterId, latestMonth.month, 3);
const fiveConsecutiveGreen = countConsecutiveGreen(chapterId, latestMonth.month, 5);
```

Where `countConsecutiveGreen` is a new internal helper that mirrors Task 2's `buildConsecutiveGreenSlide` but counts only:

```ts
async function countConsecutiveGreen(
  chapterId: string, currentMonth: string, requiredMonths: number
): Promise<number> {
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { lt: currentMonth } },
    select: { month: true }, distinct: ["month"],
    orderBy: { month: "desc" }, take: requiredMonths,
  });
  if (previousMonths.length !== requiredMonths) return 0;
  const greenRows = await prisma.monthlyScore.findMany({
    where: {
      chapterId, colorStatus: "GREEN",
      month: { in: previousMonths.map((m) => m.month) },
    },
    select: { memberId: true, totalScore: true },
  });
  return filterConsecutiveGreenMembers(
    greenRows.map((r) => ({ memberId: r.memberId, totalScore: r.totalScore, member: {} })),
    requiredMonths
  ).length;
}
```

### Step 3: Verify

- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/slide-health.test.mjs` → all pass including new slide_21b assertions
- Hit the health endpoint locally (`curl http://localhost:3000/api/ppt/slide-health`); confirm `fiveConsecutiveGreen` appears in the `rulesBasedCounts` block and that `slide_21b_5_consecutive_months` shows status `NO_DATA` (when count=0) or `OK` (when >0).

### Step 4: Commit

```bash
git add src/lib/ppt/rules-based-counts.ts src/lib/ppt/slide-health.mjs tests/unit/slide-health.test.mjs
git commit -m "feat(ppt): add slide_21b count to rules-based health diagnostic"
```

---

## Task 9: Final verification

### Step 1: Full TS + test + build

Run in parallel:
- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/` → all pass
- `npx next build` → exit 0

### Step 2: Local PPT generation diff

```bash
npm run dev &
sleep 10
curl -s -o /tmp/ppt-after.pptx http://localhost:3000/api/ppt/auto-generate -X POST
```

Open `/tmp/ppt-before.pptx` (from Task 0) and `/tmp/ppt-after.pptx` side-by-side. Verify:

- ✅ slide_46 Weekly Presentation — identical cards, same seating order.
- ✅ slide_53–57 VP stats — identical values (they still auto-compute for now).
- ✅ slide_58 Referral Passed Last Month — same two stat boxes.
- ✅ slide_66 Referrals & Testimonials — identical cards INCLUDING the 3 stat boxes per member.
- ✅ slide_83–87 Weekly Stats — identical values.
- ✅ slide_21 Green Smiley — same member list.
- 🆕 slide_21b 5 Consecutive Green Months — either populated (validate against DB) or skipped (empty).
- ❌ slide_65b Member I Haves — should NOT appear.

Kill dev server.

### Step 3: Report back to user

Post the diff results. Include any anomalies. **DO NOT push, DO NOT create MR, DO NOT run gitlab commands** without explicit "yes, ship it" from the user.

### Step 4: Upon user approval — follow the deployment workflow in CLAUDE rules

1. Push to `gitlab` remote
2. Create MR via `gh`/`curl` using the project's standard command
3. Set auto-merge when pipeline succeeds
4. Verify prod: `curl -s https://kronos.letsdoitsmartly.com/api/health`
5. Sanity-check the PPT auto-generate endpoint in prod.

---

## Post-merge cleanup (NOT part of this plan — just noted)

- `slide_65b_member_i_haves` prod DB row: already deleted during brainstorming (2026-04-17, chapter `612ceca3-…`). No follow-up needed.
- Topics deferred to separate plans: Champions expansion, configurable club thresholds, new rule slides (Red Members / Most Improved), rule transparency UI, manual-input UI for DATA_DRIVEN stat slides.

---

## Files changed summary

**Created (4):**
- `src/lib/ppt/rules/consecutive-green-members.mjs`
- `src/lib/ppt/rules/consecutive-green-members.ts`
- `tests/unit/consecutive-green-members.test.mjs`
- `tests/unit/slide-catalog-integrity.test.mjs`

**Modified (6):**
- `src/lib/ppt-slides.ts` — 3 edits: remove 65b line, flip 21b type, flip 66 type + fix templateKey
- `src/lib/ppt/generators/rules-based.ts` — add helper import, extract `buildConsecutiveGreenSlide`, add 21b call, absorb slide_46, slide_66, slide_58, slide_83–86, add `loadWeeklyTotals`, `loadSeatingOrder`, `resolveWeeklyMemberOrder`; extend `buildRulesBasedSlides` signature to `(slides, chapterId, members, body)`
- `src/lib/ppt/generators/data-driven.ts` — remove slide_46, slide_66, slide_58, slide_83–86 blocks; split `buildStatsSlides` to keep only 53–57 + 87; remove orphan `loadSeatingOrder`
- `src/lib/ppt/rules-based-counts.ts` — add `fiveConsecutiveGreen` field + helper; reuse pure `filterConsecutiveGreenMembers`
- `src/lib/ppt/slide-health.mjs` — add `slide_21b_5_consecutive_months` entry to `RULES_BASED_MAP` so the new count drives the health status
- `tests/unit/slide-health.test.mjs` — add coverage for new slide_21b status branch
- `src/app/api/ppt/auto-generate/route.ts` — update the `buildRulesBasedSlides` call site to pass `members` and `body`

**Call-site updates:**
- PPT auto-generate API route — pass `members` and `body` to `buildRulesBasedSlides`

**No DB migrations. No Python changes. No schema changes.**
