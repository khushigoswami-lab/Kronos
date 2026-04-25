# PPT Slide Health & Designation Exclusivity — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Diagnose why designation-based slides render blank, enforce one-role-per-slide exclusivity, and expose a Slide Health report in Slide Manager.

**Architecture:** Single Next.js branch `feat/ppt-slide-health-exclusivity`. Fix the template-divergence bug first (backward-compatible, no schema change) so prod benefits immediately even before the migration. Then add the health endpoint, then the UI, then the enforcement API + picker, then the schema migration (guarded by a pre-flight check). Companion design doc: [docs/plans/2026-04-17-ppt-slide-health-exclusivity-design.md](docs/plans/2026-04-17-ppt-slide-health-exclusivity-design.md).

**Tech Stack:** Next.js 16, Prisma 5.22, PostgreSQL 15, React 19, shadcn/ui, Tailwind, lucide-react, @tanstack/react-query, zod. Tests: `node:test` + `.mjs` files under `tests/unit/`.

**UI gates:** Tasks 5 and 6 require `/ui-ux-pro-max` + `/frontend-design` invocation before coding.

---

## Pre-flight

**Task 0: Create branch + verify clean state**

**Step 1:** From `main`, create feature branch.

```bash
cd d:/Projects/GoGreen
git checkout main && git pull
git checkout -b feat/ppt-slide-health-exclusivity
```

**Step 2:** Verify test runner works against an existing test.

Run: `node --test tests/unit/resolve-category-subtitle.test.mjs`
Expected: `# tests` / `# pass` / `# fail 0`.

**Step 3:** Verify tsc + build baseline (so any breakage later is ours).

Run in parallel:
- `npx tsc --noEmit` → exit 0
- `npx next build` → exit 0 (may take 60s)

---

## Task 1: Generator reads template from catalog (fix template divergence)

**Why first:** this single change unblocks Gold Sponsor, Leadership Team, Membership Committee, and 13 other slides in prod without any schema change. Everything else builds on a working generator.

**Files:**
- Modify: [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts)
- Create: `src/lib/ppt/slide-template-lookup.mjs` — pure helper for test + runtime reuse
- Create: `src/lib/ppt/slide-template-lookup.ts` — re-exports `.mjs` for TS callers
- Create: `tests/unit/slide-template-lookup.test.mjs`

### Step 1: Write failing test for the lookup helper

Create `tests/unit/slide-template-lookup.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTemplateKey } from "../../src/lib/ppt/slide-template-lookup.mjs";

test("returns catalog template for known slide", () => {
  assert.equal(resolveTemplateKey("slide_06_gold_sponsor"), "grid");
  assert.equal(resolveTemplateKey("slide_11_leadership_team"), "side_by_side");
  assert.equal(resolveTemplateKey("slide_12_membership_committee"), "committee");
});

test("returns undefined for unknown slide id", () => {
  assert.equal(resolveTemplateKey("slide_does_not_exist"), undefined);
});

test("is immune to DB-stored templateKey — catalog is authoritative", () => {
  // Even if caller passes a stale mapping object, only the slideId matters.
  assert.equal(resolveTemplateKey("slide_14_visitor_host_lead"), "side_by_side");
});
```

### Step 2: Run test; confirm FAIL

Run: `node --test tests/unit/slide-template-lookup.test.mjs`
Expected: FAIL — "Cannot find module …slide-template-lookup.mjs".

### Step 3: Implement the helper (duplicate catalog facts inline, no TS import)

Create `src/lib/ppt/slide-template-lookup.mjs`:

```js
// Source of truth for slide templates. Mirrors SLIDE_CATALOG in slide-template-lookup.ts
// Hand-curated here as a .mjs so node:test can import without a TS build step.
// Keep in sync with src/lib/ppt-slides.ts.
const TEMPLATES_BY_SLIDE_ID = new Map([
  ["slide_03_success_story", "grid"],
  ["slide_04_president_announcement_1", "single_person"],
  ["slide_05_title_sponsor", "single_person"],
  ["slide_06_gold_sponsor", "grid"],
  ["slide_07_silver_sponsors", "grid"],
  ["slide_08_chapter_partners", "grid"],
  ["slide_09_visitor_gifting_partners", "grid"],
  ["slide_10_president_announcement_2", "single_person"],
  ["slide_11_leadership_team", "side_by_side"],
  ["slide_12_membership_committee", "committee"],
  ["slide_13_leadership_team_2", "side_by_side"],
  ["slide_14_visitor_host_lead", "side_by_side"],
  ["slide_15_visitor_host_members", "grid"],
  ["slide_16_president_announcement_3", "single_person"],
  ["slide_17_extended_lt", "grid"],
  ["slide_17b_notable_networker", "single_person"],
  ["slide_22_mentor_coordinator", "grid"],
  ["slide_23_mentors", "grid"],
  ["slide_24_president_announcement_4", "single_person"],
  ["slide_25_title_sponsor_2", "single_person"],
  ["slide_27_president_announcement_5", "single_person"],
  ["slide_35_networking_education", "single_person"],
  ["slide_36_president_announcement_6", "single_person"],
  ["slide_38_president_announcement_7", "single_person"],
  ["slide_39_gold_sponsor_2", "grid"],
  ["slide_41_president_announcement_8", "single_person"],
  ["slide_48_president_announcement_9", "single_person"],
  ["slide_49_silver_sponsor_announce", "grid"],
  ["slide_62_feature_presentor_1", "image_slide"],
  ["slide_62c_feature_presentor_2", "image_slide"],
  ["slide_63_launchpad", "image_slide"],
  ["slide_64_president_announcement_10", "single_person"],
  ["slide_68_president_announcement_11", "single_person"],
  ["slide_70_st_report_2", "title_only"],
  ["slide_75_president_announcement_12", "single_person"],
  ["slide_76_training_announcement", "grid"],
  ["slide_80_symposium_announcement", "grid"],
  ["slide_81_st_announcement", "single_person"],
  ["slide_91_president_announcement_13", "single_person"],
]);

export function resolveTemplateKey(slideId) {
  return TEMPLATES_BY_SLIDE_ID.get(slideId);
}
```

Create `src/lib/ppt/slide-template-lookup.ts`:

```ts
// Thin TS re-export so TS callers get the same runtime as tests.
// Keep the .mjs as the canonical source.
export { resolveTemplateKey } from "./slide-template-lookup.mjs";
```

### Step 4: Run test; confirm PASS

Run: `node --test tests/unit/slide-template-lookup.test.mjs`
Expected: `# pass 3` / `# fail 0`.

### Step 5: Wire generator to use the lookup

Modify [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts):

- At top, add: `import { resolveTemplateKey } from "../slide-template-lookup";`
- In the mapping loop, replace **every** use of `mapping.slideTemplateKey` with:
  ```ts
  const templateKey = resolveTemplateKey(mapping.slideId);
  if (!templateKey) continue; // Skip mappings pointing at non-catalog slides
  ```
- Pass `templateKey` (not `mapping.slideTemplateKey`) to `buildSlideData(...)` and to the `MULTI_MEMBER_TEMPLATES.has(...)` check.

Verify the MULTI_MEMBER_TEMPLATES set — it currently contains `["multi_person", "grid"]`. The catalog uses `grid` for multi-member slides. **Add `side_by_side` IF** those slides should overflow (check: slide_11 has 2 members with default `maxPerSlide=8`, so no overflow yet — leave set unchanged, `side_by_side` stays non-splittable which is correct).

### Step 6: Run tsc to verify types

Run: `npx tsc --noEmit`
Expected: exit 0.

### Step 7: Add a generator regression test

Create `tests/unit/designation-template-resolution.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTemplateKey } from "../../src/lib/ppt/slide-template-lookup.mjs";

test("every prod slide_id present in the audit resolves to a catalog template", () => {
  // These are the slideIds currently stored in prod RoleSlideMapping rows
  // (excluding the 3 invalid DATA_DRIVEN ones that will be deleted by migration).
  const prodSlideIds = [
    "slide_03_success_story", "slide_04_president_announcement_1",
    "slide_05_title_sponsor", "slide_06_gold_sponsor", "slide_07_silver_sponsors",
    "slide_08_chapter_partners", "slide_09_visitor_gifting_partners",
    "slide_10_president_announcement_2", "slide_11_leadership_team",
    "slide_12_membership_committee", "slide_14_visitor_host_lead",
    "slide_15_visitor_host_members", "slide_16_president_announcement_3",
    "slide_17_extended_lt", "slide_17b_notable_networker",
    "slide_22_mentor_coordinator", "slide_23_mentors",
    "slide_24_president_announcement_4", "slide_25_title_sponsor_2",
    "slide_27_president_announcement_5", "slide_36_president_announcement_6",
    "slide_38_president_announcement_7", "slide_39_gold_sponsor_2",
    "slide_41_president_announcement_8", "slide_48_president_announcement_9",
    "slide_49_silver_sponsor_announce", "slide_62_feature_presentor_1",
    "slide_64_president_announcement_10", "slide_68_president_announcement_11",
    "slide_75_president_announcement_12", "slide_76_training_announcement",
    "slide_81_st_announcement", "slide_91_president_announcement_13",
  ];
  for (const id of prodSlideIds) {
    assert.ok(resolveTemplateKey(id), `${id} must resolve to a template`);
  }
});
```

Run: `node --test tests/unit/designation-template-resolution.test.mjs`
Expected: PASS.

### Step 8: Commit

```bash
git add src/lib/ppt/slide-template-lookup.mjs src/lib/ppt/slide-template-lookup.ts \
        src/lib/ppt/generators/designation.ts \
        tests/unit/slide-template-lookup.test.mjs \
        tests/unit/designation-template-resolution.test.mjs
git commit -m "$(cat <<'EOF'
fix(ppt): derive designation slide template from catalog, not DB

RoleSlideMapping.slideTemplateKey in prod was stale (single_person/multi_person)
while SLIDE_CATALOG moved to grid/side_by_side/committee. The generator was
passing the stale DB value to Python, silently rendering the wrong template
layout and producing blank slides (Gold Sponsor, Leadership Team, etc.).

The catalog is now the single source of truth for template keys; the DB column
stays for now and is ignored.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Shared rules-based counts helper

**Why:** Slide Health's rules-based preview must match generator output exactly. Extracting a shared loader is the only way to prevent drift.

**Files:**
- Modify: [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts)
- Create: `src/lib/ppt/rules-based-counts.ts`

### Step 1: Extract the three count queries into a standalone module

Create `src/lib/ppt/rules-based-counts.ts` — pure DB-backed helper that returns counts only (no slide-building):

```ts
import { prisma } from "@/lib/prisma";

export type RulesBasedCounts = {
  latestMonth: string | null;
  champions: number;           // slide_37_champions
  greenSmiley: number;         // slide_21_green_smiley
  clubTierMembers: number;     // slide_18_club_recognition (members with >=4 lifetime)
  clubTierNote: string;        // human reason when zero (e.g., "lifetimeSponsorships absent in raw data")
};

export async function loadRulesBasedCounts(chapterId: string): Promise<RulesBasedCounts> {
  const latestMonth = await prisma.monthlyScore.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });
  if (!latestMonth) {
    return {
      latestMonth: null, champions: 0, greenSmiley: 0,
      clubTierMembers: 0, clubTierNote: "No monthly score data yet",
    };
  }

  const champions = await prisma.monthlyScore.count({ where: { month: latestMonth.month } });

  // Green smiley: GREEN in the 3 months before current
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { lt: latestMonth.month } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
    take: 3,
  });
  let greenSmiley = 0;
  if (previousMonths.length === 3) {
    const monthList = previousMonths.map((m) => m.month);
    const greens = await prisma.monthlyScore.findMany({
      where: { chapterId, month: { in: monthList }, colorStatus: "GREEN" },
      select: { memberId: true },
    });
    const countByMember = new Map<string, number>();
    for (const g of greens) {
      countByMember.set(g.memberId, (countByMember.get(g.memberId) ?? 0) + 1);
    }
    for (const n of countByMember.values()) if (n === 3) greenSmiley++;
  }

  // Club tier: members with lifetimeSponsorships >= 4
  const rawRows = await prisma.rawActivityData.findMany({
    where: { chapterId, reportMonth: latestMonth.month, reportType: "MONTHLY" },
    select: { rawRowData: true },
  });
  let clubTierMembers = 0;
  let rowsWithKey = 0;
  for (const row of rawRows) {
    const rd = row.rawRowData as Record<string, unknown> | null;
    if (rd && "lifetimeSponsorships" in rd) rowsWithKey++;
    const v = Number(rd?.lifetimeSponsorships ?? 0);
    if (v >= 4) clubTierMembers++;
  }
  let clubTierNote = "";
  if (clubTierMembers === 0) {
    if (rawRows.length === 0) clubTierNote = `No MONTHLY raw data for ${latestMonth.month}`;
    else if (rowsWithKey === 0) clubTierNote = "lifetimeSponsorships key absent in raw data — re-run worker fetch";
    else clubTierNote = `No members with ≥4 lifetime sponsorships in ${latestMonth.month}`;
  }

  return {
    latestMonth: latestMonth.month,
    champions, greenSmiley, clubTierMembers, clubTierNote,
  };
}
```

### Step 2: Verify tsc

Run: `npx tsc --noEmit` → exit 0.

### Step 3: Refactor rules-based generator to reuse these counts (DRY)

In [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts), the existing code is self-contained and works. **Do not restructure it yet** — the generator does more than count (builds full card arrays). The shared loader above is for the health endpoint only. Mark a TODO in `rules-based.ts`:

```ts
// TODO: When we extract card-building logic, reuse loadRulesBasedCounts from
// ../rules-based-counts to guarantee health diagnostic matches generator output.
```

### Step 4: Commit

```bash
git add src/lib/ppt/rules-based-counts.ts src/lib/ppt/generators/rules-based.ts
git commit -m "feat(ppt): add loadRulesBasedCounts helper for slide-health diagnostic

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Slide Health status computation (pure function + tests)

**Files:**
- Create: `src/lib/ppt/slide-health.mjs` — pure status logic, table-driven
- Create: `src/lib/ppt/slide-health.ts` — re-export + types
- Create: `tests/unit/slide-health.test.mjs`

### Step 1: Write failing tests first

Create `tests/unit/slide-health.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlideStatus } from "../../src/lib/ppt/slide-health.mjs";

// Minimal helpers
const slide = (overrides = {}) => ({
  slideId: "slide_06_gold_sponsor",
  type: "DESIGNATION",
  mappings: [], // [{ roleId, roleName, memberCount }]
  ...overrides,
});

test("DESIGNATION with 1 mapping and members → OK", () => {
  const r = computeSlideStatus(slide({ mappings: [{ roleId: "r1", roleName: "Gold Sponsor", memberCount: 1 }] }));
  assert.equal(r.status, "OK");
  assert.deepEqual(r.linkedRole, { id: "r1", name: "Gold Sponsor", memberCount: 1 });
});

test("DESIGNATION with 0 mappings → UNMAPPED", () => {
  const r = computeSlideStatus(slide({ mappings: [] }));
  assert.equal(r.status, "UNMAPPED");
  assert.match(r.issue, /No role linked/);
});

test("DESIGNATION with 1 mapping and 0 members → EMPTY_ROLE", () => {
  const r = computeSlideStatus(slide({ mappings: [{ roleId: "r1", roleName: "Gold Sponsor", memberCount: 0 }] }));
  assert.equal(r.status, "EMPTY_ROLE");
  assert.match(r.issue, /0 members/);
});

test("DESIGNATION with 2 mappings → CONFLICT with role names in message", () => {
  const r = computeSlideStatus(slide({
    mappings: [
      { roleId: "r1", roleName: "LVH", memberCount: 1 },
      { roleId: "r2", roleName: "Visitor Host team - Lead", memberCount: 1 },
    ],
  }));
  assert.equal(r.status, "CONFLICT");
  assert.match(r.issue, /LVH/);
  assert.match(r.issue, /Visitor Host team - Lead/);
});

test("DATA_DRIVEN slide with accidental mapping → INVALID_MAPPING", () => {
  const r = computeSlideStatus(slide({
    type: "DATA_DRIVEN",
    mappings: [{ roleId: "r1", roleName: "One Plus", memberCount: 1 }],
  }));
  assert.equal(r.status, "INVALID_MAPPING");
});

test("DATA_DRIVEN with no mappings → OK", () => {
  const r = computeSlideStatus(slide({ type: "DATA_DRIVEN", mappings: [] }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_18 with 0 club members → NO_DATA with specific note", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_club_recognition",
    type: "RULES_BASED",
    rulesBasedCounts: { clubTierMembers: 0, clubTierNote: "lifetimeSponsorships key absent" },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /lifetimeSponsorships key absent/);
});

test("RULES_BASED slide_18 with members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_club_recognition",
    type: "RULES_BASED",
    rulesBasedCounts: { clubTierMembers: 5, clubTierNote: "" },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_37 champions with 0 scores → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_37_champions", type: "RULES_BASED",
    rulesBasedCounts: { champions: 0, clubTierMembers: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("STATIC slide → always OK", () => {
  const r = computeSlideStatus(slide({ type: "STATIC", mappings: [] }));
  assert.equal(r.status, "OK");
});
```

### Step 2: Run test; confirm FAIL

Run: `node --test tests/unit/slide-health.test.mjs`
Expected: FAIL — "Cannot find module …slide-health.mjs".

### Step 3: Implement

Create `src/lib/ppt/slide-health.mjs`:

```js
// Pure status computation for a single slide. No I/O.
// Inputs come from the health endpoint which loads them once per request.

const RULES_BASED_MAP = {
  slide_37_champions: (c) => ({ count: c.champions ?? 0, note: c.champions ? "" : "No monthly scores available" }),
  slide_21_green_smiley: (c) => ({ count: c.greenSmiley ?? 0, note: c.greenSmiley ? "" : "No members green in 3 prior months" }),
  slide_18_club_recognition: (c) => ({ count: c.clubTierMembers ?? 0, note: c.clubTierNote ?? "" }),
};

export function computeSlideStatus(input) {
  const { slideId, type, mappings = [], rulesBasedCounts = {} } = input;

  if (type === "DESIGNATION") {
    if (mappings.length > 1) {
      const names = mappings.map((m) => m.roleName).join(", ");
      return { status: "CONFLICT", issue: `Mapped to multiple roles: ${names}. Fix in Designations page.` };
    }
    if (mappings.length === 0) {
      return { status: "UNMAPPED", issue: "No role linked. Link a role in the Designations page." };
    }
    const m = mappings[0];
    if (m.memberCount === 0) {
      return {
        status: "EMPTY_ROLE",
        issue: `Role '${m.roleName}' has 0 members assigned.`,
        linkedRole: { id: m.roleId, name: m.roleName, memberCount: 0 },
      };
    }
    return {
      status: "OK",
      linkedRole: { id: m.roleId, name: m.roleName, memberCount: m.memberCount },
    };
  }

  if (type === "RULES_BASED") {
    const fn = RULES_BASED_MAP[slideId];
    if (!fn) return { status: "OK" }; // Unknown rules-based slide — treat as OK
    const { count, note } = fn(rulesBasedCounts);
    if (count === 0) return { status: "NO_DATA", issue: note || "Generator would produce no rows" };
    return { status: "OK" };
  }

  // DATA_DRIVEN / STATIC — only flag if accidentally mapped
  if (mappings.length > 0) {
    return {
      status: "INVALID_MAPPING",
      issue: `${type} slide has ${mappings.length} role mapping(s). Only DESIGNATION slides may be linked.`,
    };
  }
  return { status: "OK" };
}
```

Create `src/lib/ppt/slide-health.ts`:

```ts
export type SlideHealthStatus =
  | "OK" | "UNMAPPED" | "EMPTY_ROLE" | "NO_DATA" | "CONFLICT" | "INVALID_MAPPING";

export type SlideHealthRow = {
  slideId: string;
  label: string;
  type: "DESIGNATION" | "RULES_BASED" | "DATA_DRIVEN" | "STATIC";
  section: string;
  status: SlideHealthStatus;
  linkedRole?: { id: string; name: string; memberCount: number };
  issue?: string;
};

export { computeSlideStatus } from "./slide-health.mjs";
```

### Step 4: Run test; confirm PASS

Run: `node --test tests/unit/slide-health.test.mjs`
Expected: `# pass 10` / `# fail 0`.

### Step 5: Commit

```bash
git add src/lib/ppt/slide-health.mjs src/lib/ppt/slide-health.ts tests/unit/slide-health.test.mjs
git commit -m "feat(ppt): slide health status computation + tests

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: `/api/ppt/slide-health` endpoint

**Files:**
- Create: `src/app/api/ppt/slide-health/route.ts`

### Step 1: Implement the route

Create `src/app/api/ppt/slide-health/route.ts`:

```ts
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { computeSlideStatus, type SlideHealthRow } from "@/lib/ppt/slide-health";
import { loadRulesBasedCounts } from "@/lib/ppt/rules-based-counts";

async function getChapterId(): Promise<string | null> {
  const chapter = await prisma.chapter.findFirst({
    where: { status: "ACTIVE" }, select: { id: true },
  });
  return chapter?.id ?? null;
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const chapterId = await getChapterId();
    if (!chapterId) return NextResponse.json({ rows: [] });

    // Fetch all mappings + role + member count, keyed by slideId
    const mappings = await prisma.roleSlideMapping.findMany({
      include: {
        roleDefinition: {
          include: { _count: { select: { designations: { where: { chapterId } } } } },
        },
      },
    });
    type MappingInfo = { roleId: string; roleName: string; memberCount: number };
    const bySlide = new Map<string, MappingInfo[]>();
    for (const m of mappings) {
      const arr = bySlide.get(m.slideId) ?? [];
      arr.push({
        roleId: m.roleDefinition.id,
        roleName: m.roleDefinition.name,
        memberCount: m.roleDefinition._count.designations,
      });
      bySlide.set(m.slideId, arr);
    }

    const rulesBasedCounts = await loadRulesBasedCounts(chapterId);

    const rows: SlideHealthRow[] = SLIDE_CATALOG.map((spec) => {
      const mappingInfos = bySlide.get(spec.id) ?? [];
      const { status, issue, linkedRole } = computeSlideStatus({
        slideId: spec.id, type: spec.type, mappings: mappingInfos, rulesBasedCounts,
      });
      return {
        slideId: spec.id, label: spec.label, type: spec.type, section: spec.section,
        status, issue, linkedRole,
      };
    });

    return NextResponse.json({ rows, rulesBasedCounts });
  } catch (e) {
    console.error("slide-health error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
```

### Step 2: Verify tsc + endpoint works manually

Run: `npx tsc --noEmit` → exit 0.

Start dev: `npm run dev` (background).

Then: `curl -s http://localhost:3000/api/ppt/slide-health | head -c 800` (requires an authenticated session; use the app UI instead if curl 401s).

**Expected behavior:** returns JSON with `rows` array, 94+ entries, and specific slides flagged:
- `slide_13_leadership_team_2` → status `UNMAPPED`
- `slide_09_visitor_gifting_partners` → status `EMPTY_ROLE`
- `slide_14_visitor_host_lead` → status `CONFLICT` (until duplicate resolved)
- `slide_21c_one_plus`, `slide_43_new_induction_member`, `slide_78_event_announcement` → status `INVALID_MAPPING`
- `slide_18_club_recognition` → status likely `NO_DATA` with a specific `issue` string

### Step 3: Commit

```bash
git add src/app/api/ppt/slide-health/route.ts
git commit -m "feat(ppt): GET /api/ppt/slide-health diagnostic endpoint

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Slide Manager UI — pills, badges, banner

**UI skills gate:** before coding this task, invoke `/ui-ux-pro-max` and `/frontend-design`. Match existing shadcn + Tailwind aesthetic per design doc Section 3.

**Files:**
- Create: `src/hooks/useSlideHealth.ts`
- Create: `src/app/(dashboard)/slide-manager/SlideHealthPill.tsx`
- Create: `src/app/(dashboard)/slide-manager/SlideHealthBanner.tsx`
- Modify: `src/app/(dashboard)/slide-manager/page.tsx`

### Step 1: React Query hook

Create `src/hooks/useSlideHealth.ts`:

```ts
import { useQuery } from "@tanstack/react-query";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";

type Resp = { rows: SlideHealthRow[]; rulesBasedCounts: Record<string, unknown> };

export function useSlideHealth() {
  return useQuery<Resp>({
    queryKey: ["ppt", "slide-health"],
    queryFn: async () => {
      const r = await fetch("/api/ppt/slide-health");
      if (!r.ok) throw new Error(`slide-health ${r.status}`);
      return r.json();
    },
    staleTime: 30_000,
  });
}
```

### Step 2: Pill component (strict design tokens from design doc Section 3)

Create `src/app/(dashboard)/slide-manager/SlideHealthPill.tsx`:

```tsx
"use client";
import { AlertTriangle, GitMerge, Info, Link2Off, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SlideHealthStatus } from "@/lib/ppt/slide-health";

const CONFIG: Record<SlideHealthStatus, {
  label: string; classes: string; Icon: React.ComponentType<{ className?: string }>;
} | null> = {
  OK: null,
  UNMAPPED: { label: "Unmapped", classes: "text-amber-600 bg-amber-500/10 dark:text-amber-400", Icon: Link2Off },
  EMPTY_ROLE: { label: "Empty role", classes: "text-amber-600 bg-amber-500/10 dark:text-amber-400", Icon: UserX },
  NO_DATA: { label: "No data", classes: "text-slate-600 bg-slate-500/10 dark:text-slate-400", Icon: Info },
  CONFLICT: { label: "Conflict", classes: "text-red-600 bg-red-500/10 dark:text-red-400", Icon: GitMerge },
  INVALID_MAPPING: { label: "Invalid", classes: "text-red-600 bg-red-500/10 dark:text-red-400", Icon: AlertTriangle },
};

export function SlideHealthPill({ status, issue }: { status: SlideHealthStatus; issue?: string }) {
  const cfg = CONFIG[status];
  if (!cfg) return null;
  return (
    <span
      className={cn(
        "h-6 px-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5",
        "transition-colors duration-200",
        cfg.classes
      )}
      title={issue}
      aria-label={`${cfg.label}${issue ? `: ${issue}` : ""}`}
    >
      <cfg.Icon className="h-3 w-3" aria-hidden />
      {cfg.label}
    </span>
  );
}
```

### Step 3: Banner component

Create `src/app/(dashboard)/slide-manager/SlideHealthBanner.tsx`:

```tsx
"use client";
import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";

export function SlideHealthBanner({
  rows, onScrollToFirst,
}: { rows: SlideHealthRow[]; onScrollToFirst: () => void }) {
  const [dismissed, setDismissed] = useState(false);
  const problems = rows.filter((r) => r.status !== "OK");
  if (problems.length === 0 || dismissed) return null;

  const counts: Record<string, number> = {};
  for (const p of problems) counts[p.status] = (counts[p.status] ?? 0) + 1;
  const summary = Object.entries(counts)
    .map(([status, n]) => `${n} ${status.toLowerCase().replace("_", " ")}`)
    .join(" · ");

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />
      <div className="flex-1">
        <div className="font-medium">{problems.length} slides need attention</div>
        <div className="text-muted-foreground">{summary}</div>
      </div>
      <Button variant="ghost" size="sm" onClick={onScrollToFirst}>
        Scroll to first →
      </Button>
      <Button variant="ghost" size="icon" aria-label="Dismiss" onClick={() => setDismissed(true)}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
```

### Step 4: Wire into Slide Manager page

In `src/app/(dashboard)/slide-manager/page.tsx`:

- Import: `useSlideHealth`, `SlideHealthPill`, `SlideHealthBanner`.
- Inside the main component: `const { data: health } = useSlideHealth();`
- Build a map: `const healthBySlide = new Map(health?.rows?.map((r) => [r.slideId, r]) ?? []);`
- Pass the health row into each `SortableSlide`: `health={healthBySlide.get(slide.slideKey)}`.
- In `SortableSlide`, render `<SlideHealthPill status={health.status} issue={health.issue} />` and (if `health.linkedRole`) a `<Badge variant="secondary" className="cursor-pointer">👤 {health.linkedRole.name} · {health.linkedRole.memberCount}</Badge>` wrapped in `<Link href={`/designations?highlight=${health.linkedRole.id}`}>`. Use the `Users` lucide icon, not emoji.
- Render `<SlideHealthBanner rows={health?.rows ?? []} onScrollToFirst={...} />` near the top of the page (above the slide list).

### Step 5: Manual verification (screenshots)

1. `npm run dev`
2. Open `/slide-manager` in browser.
3. Verify:
   - Banner appears summarizing problems.
   - Slides with known problems show the correct pill (amber for `UNMAPPED` / `EMPTY_ROLE`, red for `CONFLICT` / `INVALID_MAPPING`, slate for `NO_DATA`).
   - OK slides show no pill.
   - Clicking role badge navigates to `/designations?highlight=<roleId>`.
   - Dark mode + light mode both readable.
   - Responsive at 375px: pill/badge wrap below label, no horizontal scroll.
4. Share screenshots with user before proceeding.

### Step 6: Verify tsc + build

Run in parallel:
- `npx tsc --noEmit` → exit 0
- `npx next build` → exit 0

### Step 7: Commit

```bash
git add src/hooks/useSlideHealth.ts \
        src/app/\(dashboard\)/slide-manager/SlideHealthPill.tsx \
        src/app/\(dashboard\)/slide-manager/SlideHealthBanner.tsx \
        src/app/\(dashboard\)/slide-manager/page.tsx
git commit -m "feat(ppt): Slide Health pills + banner in Slide Manager

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: Designations API validation + picker filter

**UI skills gate:** before UI edits in this task, re-invoke `/ui-ux-pro-max` for accessible disabled-item semantics in shadcn combobox/command.

**Files:**
- Modify: [src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts](src/app/api/chapters/%5BchapterId%5D/role-definitions/%5BroleId%5D/slide-mappings/route.ts)
- Modify: [src/app/(dashboard)/designations/page.tsx](src/app/%28dashboard%29/designations/page.tsx) — the `AddSlideMapping` picker component

### Step 1: Server-side validation

In `slide-mappings/route.ts`:

- Change the zod schema to drop `slideTemplateKey` (no longer trusted or used). Keep `displayMode` for legacy.
- Before writing, for each incoming `slideId`:
  - Look up in `SLIDE_CATALOG`; reject with 400 if not found OR if `type !== "DESIGNATION"`. Response: `{ error: "slide {id} is not a DESIGNATION slide and cannot be linked to a role" }`.
  - Inside the transaction, check `roleSlideMapping` for any row with `slideId` where `roleDefinitionId != :roleId`; if found, return 409 with body `{ error: "conflict", conflictSlide: slideId, owningRoleId: other.roleDefinitionId, owningRoleName: <resolved> }`.

Pseudocode for the insert loop inside the transaction:

```ts
for (const m of parsed.mappings) {
  const spec = SLIDE_SPEC_MAP.get(m.slideId);
  if (!spec || spec.type !== "DESIGNATION") {
    throw new HttpError(400, `Slide ${m.slideId} cannot be linked (type=${spec?.type ?? "unknown"})`);
  }
  const owner = await tx.roleSlideMapping.findUnique({ where: { slideId: m.slideId } });
  // After migration, slideId is unique; before migration, the unique is on pair.
  // Guard against pre-migration by checking that the owner, if any, belongs to roleId.
  if (owner && owner.roleDefinitionId !== roleId) {
    const ownerRole = await tx.roleDefinition.findUnique({ where: { id: owner.roleDefinitionId }, select: { id: true, name: true } });
    throw new HttpError(409, JSON.stringify({ error: "conflict", conflictSlide: m.slideId, owningRole: ownerRole }));
  }
}
```

> **Note:** `slideId.@unique` does not exist yet (added in Task 7). The 409 check above works in both the pre- and post-migration world; use `findUnique({ where: { slideId }})` guarded with a try/catch — OR use `findFirst({ where: { slideId }})` which works in both eras.

Also drop the `slideTemplateKey` from the `createMany({ data: ... })` call — the column is still in the DB until Task 7, so pass a safe placeholder until then:

```ts
slideTemplateKey: SLIDE_SPEC_MAP.get(m.slideId)?.templateKey ?? "single_person",
```

This keeps the column populated correctly (catalog-derived) until it's dropped.

### Step 2: Unit test the type check (pure function)

Create `tests/unit/designation-slide-validation.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { canRoleLinkToSlide } from "../../src/lib/ppt/designation-slide-validation.mjs";

test("accepts DESIGNATION slide", () => {
  assert.equal(canRoleLinkToSlide({ slideType: "DESIGNATION" }).ok, true);
});
test("rejects DATA_DRIVEN slide", () => {
  const r = canRoleLinkToSlide({ slideType: "DATA_DRIVEN" });
  assert.equal(r.ok, false);
  assert.match(r.reason, /DESIGNATION/);
});
test("rejects unknown slide", () => {
  const r = canRoleLinkToSlide({ slideType: undefined });
  assert.equal(r.ok, false);
});
```

Then create `src/lib/ppt/designation-slide-validation.mjs`:

```js
export function canRoleLinkToSlide({ slideType }) {
  if (slideType === "DESIGNATION") return { ok: true };
  return { ok: false, reason: `Only DESIGNATION slides may be linked to roles (got ${slideType ?? "unknown"})` };
}
```

Run: `node --test tests/unit/designation-slide-validation.test.mjs`
Expected: `# pass 3`.

### Step 3: Picker filter in UI

In the `AddSlideMapping` component of `designations/page.tsx`:

- Import `SLIDE_CATALOG` and use it to filter: `const designationSlides = SLIDE_CATALOG.filter((s) => s.type === "DESIGNATION")`.
- Also fetch `useSlideHealth` (or a lighter-weight endpoint `/api/ppt/slide-ownership`) to know which DESIGNATION slides are already linked to other roles.
- For each dropdown item:
  - If linked to ANOTHER role → render with `opacity-40`, disabled, show suffix `— linked to {ownerRole}`, and set `aria-disabled` + `aria-label`.
  - If linked to this role → already filtered out by `existingSlideIds` (current behavior).
  - Otherwise → normal.

Simpler: add a small endpoint that returns current slideId → roleId ownership; OR reuse `useSlideHealth` and extract ownership from its rows (they already carry `linkedRole`).

### Step 4: Handle 409 toast

In the mutation onError handler for `updateSlides`:

```ts
if (err.response?.status === 409) {
  const body = err.response.data;
  toast.error(`Slide "${body.conflictSlide}" is now linked to role "${body.owningRole?.name}". Refresh to see latest.`);
}
```

Use `sonner` (already a dep).

### Step 5: Manual verification

1. `npm run dev`.
2. Open `/designations`. Pick a role. Open the slide-add picker.
3. Verify only DESIGNATION slides appear.
4. Verify slides already linked to other roles appear grayed with `— linked to {role}` suffix and cannot be clicked.
5. Open a second browser, link the same slide in both, save first — second should get the toast "Slide X is now linked to role Y. Refresh to see latest."

### Step 6: Verify tsc + build

Run: `npx tsc --noEmit && npx next build`
Expected: exit 0.

### Step 7: Commit

```bash
git add src/app/api/chapters/\[chapterId\]/role-definitions/\[roleId\]/slide-mappings/route.ts \
        src/app/\(dashboard\)/designations/page.tsx \
        src/lib/ppt/designation-slide-validation.mjs \
        tests/unit/designation-slide-validation.test.mjs
git commit -m "feat(ppt): enforce DESIGNATION-only + one-role-per-slide in designations API + picker

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 7: Prisma migration — drop column, enforce unique, delete invalid rows

**Prerequisite:** the one duplicate mapping (`slide_14_visitor_host_lead`) MUST be resolved in prod via the Designations UI before deploying this migration. The pre-flight check will fail otherwise.

**Files:**
- Modify: `prisma/schema.prisma` — `RoleSlideMapping` model
- Create: `prisma/migrations/20260417XXXXXX_exclusive_role_slide_mappings/migration.sql`

### Step 1: Update `schema.prisma`

In [prisma/schema.prisma:575-587](prisma/schema.prisma#L575-L587), change the `RoleSlideMapping` model:

```prisma
model RoleSlideMapping {
  id               String           @id @default(uuid())
  roleDefinitionId String
  roleDefinition   RoleDefinition   @relation(fields: [roleDefinitionId], references: [id], onDelete: Cascade)
  slideId          String           @unique
  displayOrder     Int              @default(0)
  displayMode      SlideDisplayMode @default(COMPANY_INFO)
  createdAt        DateTime         @default(now())

  @@index([roleDefinitionId])
}
```

(Remove `slideTemplateKey` field and the `@@unique([roleDefinitionId, slideId])` directive.)

### Step 2: Generate migration

Run: `npx prisma migrate dev --name exclusive_role_slide_mappings --create-only`
Expected: creates `prisma/migrations/20260417XXXXXX_exclusive_role_slide_mappings/migration.sql` (don't apply yet).

### Step 3: Edit migration.sql to add pre-flight + cleanup

Open the generated `migration.sql`. Prepend:

```sql
-- ============================================================
-- Pre-flight: fail if any slideId is mapped to >1 role
-- ============================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "RoleSlideMapping"
    GROUP BY "slideId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate RoleSlideMapping.slideId rows exist. Resolve in Designations UI before migrating.';
  END IF;
END $$;

-- ============================================================
-- Delete invalid mappings (slides that are not DESIGNATION type)
-- ============================================================
DELETE FROM "RoleSlideMapping"
WHERE "slideId" IN (
  'slide_21c_one_plus',
  'slide_43_new_induction_member',
  'slide_78_event_announcement'
);
```

Then let Prisma's generated section follow (drop column, drop old unique, add new unique).

### Step 4: Apply locally against a prod clone

**Safe dry run — use a snapshot, not live prod.** Take a local snapshot first:

```bash
ssh bni@192.168.2.25 "docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr --no-owner --no-privileges" > /tmp/prod-snapshot.sql
# Restore into local dev DB
docker compose -f docker-compose.yml up -d db
psql -h localhost -U postgres -d bni_tlr_dev < /tmp/prod-snapshot.sql
```

Seed one duplicate (simulate prod pre-cleanup state) to verify the pre-flight fires:

```sql
-- Keep the existing duplicate; run migrate
```

Run: `npx prisma migrate dev`
Expected: **FAILS** with "Duplicate RoleSlideMapping.slideId rows exist." (confirms pre-flight works).

Resolve duplicate manually:
```sql
DELETE FROM "RoleSlideMapping" WHERE "slideId" = 'slide_14_visitor_host_lead' AND "roleDefinitionId" = '<lvh-role-id>';
```

Re-run: `npx prisma migrate dev`
Expected: SUCCESS.

### Step 5: Verify schema post-migration

```sql
\d "RoleSlideMapping"
```
Expected:
- No `slideTemplateKey` column.
- `slideId` has UNIQUE constraint.
- Only 33 rows remain (37 original − 3 invalid − 1 duplicate).

### Step 6: Commit

```bash
git add prisma/schema.prisma prisma/migrations/20260417*/migration.sql
git commit -m "feat(ppt): migrate RoleSlideMapping to slideId-unique + drop slideTemplateKey

Pre-flight guard fails if duplicate slideId mappings exist — resolve in UI first.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 8: Verification + MR

### Step 1: Full suite green

Run each, all must pass:
- `node --test tests/unit/*.test.mjs` → all PASS
- `npx tsc --noEmit` → exit 0
- `npx next build` → exit 0
- `npm run lint` → exit 0

### Step 2: Manual end-to-end

1. Point dev at prod snapshot. Apply migration.
2. Open `/slide-manager`, verify Slide Health shows:
   - Zero `CONFLICT` rows.
   - Zero `INVALID_MAPPING` rows.
   - Exactly 6 `UNMAPPED` (slide_13, slide_35, slide_62c, slide_63, slide_70, slide_80).
   - Exactly 1 `EMPTY_ROLE` (slide_09).
   - Rules-based `NO_DATA` rows match `loadRulesBasedCounts` output.
3. Run auto-generate; download the PPT; confirm Gold Sponsor, Leadership Team, Membership Committee now render with members.

### Step 3: Show user screenshots before MR.

### Step 4: After approval, push + MR

**DO NOT PUSH UNTIL USER APPROVES.**

```bash
git push -u gitlab feat/ppt-slide-health-exclusivity
```

Then create the MR (user-approved step — use the GitLab API call documented in CLAUDE.md § Deployment Workflow). Flag in the MR description:

> **Manual pre-deploy step:** Resolve `slide_14_visitor_host_lead` duplicate in the prod Designations UI before CI merges, otherwise migration fails pre-flight (safe — migration is transactional and rolls back).

### Step 5: Post-deploy verification

After CI deploys:
- `curl -s https://kronos.letsdoitsmartly.com/api/health` → 200
- Open Slide Manager in prod; confirm Slide Health returns 0 `CONFLICT` / 0 `INVALID_MAPPING`.
- Generate a test PPT; verify Gold Sponsor / Leadership Team / Membership Committee render correctly.

---

## Acceptance Criteria Checklist

- [ ] Every `.mjs` test file passes.
- [ ] `npx tsc --noEmit` exits 0.
- [ ] `npx next build` exits 0.
- [ ] `/api/ppt/slide-health` returns rows for the entire `SLIDE_CATALOG`.
- [ ] Slide Manager shows amber/red/slate pills with lucide icons, no emoji, no green "OK" pill.
- [ ] Role badges are clickable and deep-link to `/designations?highlight=<roleId>`.
- [ ] Responsive at 375px, 768px, 1024px, 1440px.
- [ ] Dark + light mode contrast ≥ 4.5:1 for pill text.
- [ ] Designations picker shows only DESIGNATION slides; already-linked ones grayed with role suffix.
- [ ] Server rejects non-DESIGNATION slideId (400) and already-owned slideId (409).
- [ ] Migration fails pre-flight when duplicate exists; succeeds once resolved.
- [ ] `RoleSlideMapping.slideTemplateKey` column is gone post-migration.
- [ ] `RoleSlideMapping.slideId` is unique post-migration.
- [ ] Prod PPT auto-generate output visually correct for Gold Sponsor, Leadership Team, Membership Committee.
