# Triple and Four Diamond Clubs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add exclusive Triple Diamond (18-23 lifetime sponsorships) and Four Diamonds (24+) recognition slides to the automatic Clubs & Recognition flow, while empty tiers render zero slides and consume zero slide numbers.

**Architecture:** Put all club boundaries in one pure typed rules module consumed by both the slide generator and health-count loader. Add the two canonical definitions to the TypeScript catalog, Python meeting config, and a preflighted idempotent SQL migration. A separate pure final-payload guard suppresses only the two new Diamond keys across all three deck-generation routes.

**Tech Stack:** Next.js 16, TypeScript, Prisma/PostgreSQL, Node `node:test`, Vitest, Python 3, `python-pptx`, Pytest.

## Global Constraints

- Work only in `G:\Projects\GoGreen\.worktrees\triple-four-diamond-clubs` on `feat/triple-four-diamond-clubs`.
- Preserve the approved source field: latest monthly `RawActivityData.rawRowData.lifetimeSponsorships`.
- Preserve the current raw-row membership scope. Do not add a `Member.status` filter.
- Assign every member to the highest qualifying tier only.
- Keep Gold Club 6-7 unsupported; do not add a Gold slide.
- Use exact new rendered titles: `Triple Diamond Club` and `Four Diamonds Club`.
- Do not change Silver Sponsor A-F role mappings, templates, migrations, or tests.
- Treat the six existing failures in `tests/unit/seed-role-defaults-silver-sponsors.test.mjs` as a documented baseline. The Node-suite gate is no additional failures.
- Add one failing test before each production change, make it pass, rerun the focused regression set, then commit.
- Deliver through a merge request to `main`; do not push directly to `main`, run manual production SQL, or generate a deck during a mixed-version rollout.

---

### Task 1: Create the shared club-tier contract and wire the generator

**Files:**

- Create: `src/lib/ppt/rules/club-tiers.ts`
- Create: `tests/unit/club-tier-classification.test.mjs`
- Modify: `src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts:70-190`
- Modify: `src/lib/ppt/generators/rules-based.ts:1-46`
- Modify: `src/lib/ppt/generators/rules-based.ts:465-539`

- [ ] **Step 1: Write the failing boundary and generator-contract test**

Create `tests/unit/club-tier-classification.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CLUB_TIERS,
  classifyClubTier,
  countClubTierValues,
  parseLifetimeSponsorships,
} from "../../src/lib/ppt/rules/club-tiers.ts";

test("17, 18, 23, and 24 select exactly Double, Triple, Triple, and Four", () => {
  assert.equal(classifyClubTier(17)?.key, "doubleDiamond");
  assert.equal(classifyClubTier(18)?.key, "tripleDiamond");
  assert.equal(classifyClubTier(23)?.key, "tripleDiamond");
  assert.equal(classifyClubTier(24)?.key, "fourDiamonds");
});

test("all club boundaries are exclusive and Gold 6-7 remains unsupported", () => {
  assert.equal(classifyClubTier(3), null);
  assert.equal(classifyClubTier(4)?.key, "silver");
  assert.equal(classifyClubTier(5)?.key, "silver");
  assert.equal(classifyClubTier(6)?.key, "gold");
  assert.equal(classifyClubTier(7)?.key, "gold");
  assert.equal(classifyClubTier(8)?.key, "vilfredo");
  assert.equal(classifyClubTier(11)?.key, "vilfredo");
  assert.equal(classifyClubTier(12)?.key, "doubleDiamond");
});

test("missing, blank, and non-numeric values do not qualify", () => {
  assert.equal(classifyClubTier(undefined), null);
  assert.equal(classifyClubTier(null), null);
  assert.equal(classifyClubTier(""), null);
  assert.equal(classifyClubTier("not-a-number"), null);
  assert.equal(classifyClubTier(Number.POSITIVE_INFINITY), null);
});

test("lifetime parser accepts finite numeric values and rejects unusable values", () => {
  assert.equal(parseLifetimeSponsorships(18), 18);
  assert.equal(parseLifetimeSponsorships("24"), 24);
  assert.equal(parseLifetimeSponsorships(undefined), null);
  assert.equal(parseLifetimeSponsorships(null), null);
  assert.equal(parseLifetimeSponsorships(""), null);
  assert.equal(parseLifetimeSponsorships("   "), null);
  assert.equal(parseLifetimeSponsorships("not-a-number"), null);
});

test("render-count helper uses the same exclusive partitions", () => {
  assert.deepEqual(
    countClubTierValues([4, 5, 6, 7, 8, 11, 12, 17, 18, 23, 24]),
    {
      silverClubMembers: 2,
      vilfredoClubMembers: 2,
      doubleDiamondClubMembers: 2,
      tripleDiamondClub: 2,
      fourDiamondsClub: 1,
    },
  );
});

test("new tiers carry exact keys and rendered titles", () => {
  const byKey = new Map(CLUB_TIERS.map((tier) => [tier.key, tier]));
  assert.equal(byKey.get("tripleDiamond")?.slideKey, "slide_20a_triple_diamond_club");
  assert.equal(byKey.get("tripleDiamond")?.renderTitle, "Triple Diamond Club");
  assert.equal(byKey.get("fourDiamonds")?.slideKey, "slide_20b_four_diamonds_club");
  assert.equal(byKey.get("fourDiamonds")?.renderTitle, "Four Diamonds Club");
});

test("rules generator consumes the shared classifier and renderTitle", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(
    join(here, "..", "..", "src", "lib", "ppt", "generators", "rules-based.ts"),
    "utf8",
  );
  assert.match(source, /from ["']\.\.\/rules\/club-tiers["']/);
  assert.match(source, /classifyClubTier\s*\(/);
  assert.match(source, /title:\s*tier\.renderTitle/);
  assert.match(source, /\.sort\(\(a, b\) => b\.count - a\.count\)/);
  assert.doesNotMatch(source, /const CLUB_TIERS\s*=/);
});
```

In `src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts`, add this helper after `makeMember`:

```ts
function makeClubRow(memberId: string, lifetimeSponsorships: number) {
  return {
    memberId,
    rawRowData: { lifetimeSponsorships },
    member: {
      firstName: "Member",
      lastName: String(lifetimeSponsorships),
      company: `Company ${lifetimeSponsorships}`,
      category: "",
      profile: null,
    },
  };
}
```

Append this test inside the existing `buildRulesBasedSlides` describe:

```ts
  it("routes 17, 18, 23, and 24 to exclusive ordered Diamond slides", async () => {
    const clubRows = [
      makeClubRow("member-12", 12),
      makeClubRow("member-17", 17),
      makeClubRow("member-18", 18),
      makeClubRow("member-23", 23),
      makeClubRow("member-24", 24),
    ];
    const findMany = vi.mocked(prisma.rawActivityData.findMany);
    findMany.mockReset();
    findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce(clubRows as never);

    const slides: Record<string, SlideData> = {};
    const members = [makeMember("weekly-member")];
    await buildRulesBasedSlides(
      slides,
      CHAPTER_ID,
      members,
      { meetingDate: "2026-05-13" },
      members,
    );

    const names = (slideKey: string) =>
      (slides[slideKey] as { people: Array<{ name: string }> }).people.map(
        (person) => person.name,
      );

    expect(slides.slide_20_double_diamond_club.title).toBe("Double Diamond Club Members");
    expect(names("slide_20_double_diamond_club")).toEqual(["Member 17", "Member 12"]);
    expect(slides.slide_20a_triple_diamond_club.title).toBe("Triple Diamond Club");
    expect(names("slide_20a_triple_diamond_club")).toEqual(["Member 23", "Member 18"]);
    expect(slides.slide_20b_four_diamonds_club.title).toBe("Four Diamonds Club");
    expect(names("slide_20b_four_diamonds_club")).toEqual(["Member 24"]);

    const allRenderedNames = [
      ...names("slide_20_double_diamond_club"),
      ...names("slide_20a_triple_diamond_club"),
      ...names("slide_20b_four_diamonds_club"),
    ];
    expect(new Set(allRenderedNames).size).toBe(allRenderedNames.length);
  });
```

- [ ] **Step 2: Run the test and confirm it fails for the missing module**

Run:

```powershell
node --test tests/unit/club-tier-classification.test.mjs
npx vitest run src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts
```

Expected: Node fails with `ERR_MODULE_NOT_FOUND` for `src/lib/ppt/rules/club-tiers.ts`; Vitest fails because current 18+ and 24+ tiers have no slide keys and therefore emit no Triple/Four payloads.

- [ ] **Step 3: Implement the shared tier module**

Create `src/lib/ppt/rules/club-tiers.ts`:

```ts
export type ClubTierKey =
  | "fourDiamonds"
  | "tripleDiamond"
  | "doubleDiamond"
  | "vilfredo"
  | "gold"
  | "silver";

export type ClubCountKey =
  | "silverClubMembers"
  | "vilfredoClubMembers"
  | "doubleDiamondClubMembers"
  | "tripleDiamondClub"
  | "fourDiamondsClub";

export type ClubTier = {
  key: ClubTierKey;
  min: number;
  label: string;
  renderTitle: string;
  slideKey: string | null;
  countKey: ClubCountKey | null;
};

export const CLUB_TIERS: readonly ClubTier[] = Object.freeze([
  {
    key: "fourDiamonds",
    min: 24,
    label: "Four Diamonds Club",
    renderTitle: "Four Diamonds Club",
    slideKey: "slide_20b_four_diamonds_club",
    countKey: "fourDiamondsClub",
  },
  {
    key: "tripleDiamond",
    min: 18,
    label: "Triple Diamond Club",
    renderTitle: "Triple Diamond Club",
    slideKey: "slide_20a_triple_diamond_club",
    countKey: "tripleDiamondClub",
  },
  {
    key: "doubleDiamond",
    min: 12,
    label: "Double Diamond Club",
    renderTitle: "Double Diamond Club Members",
    slideKey: "slide_20_double_diamond_club",
    countKey: "doubleDiamondClubMembers",
  },
  {
    key: "vilfredo",
    min: 8,
    label: "Vilfredo Club",
    renderTitle: "Vilfredo Club Members",
    slideKey: "slide_19_vilfredo_club",
    countKey: "vilfredoClubMembers",
  },
  {
    key: "gold",
    min: 6,
    label: "Gold Club",
    renderTitle: "Gold Club Members",
    slideKey: null,
    countKey: null,
  },
  {
    key: "silver",
    min: 4,
    label: "Silver Club",
    renderTitle: "Silver Club Members",
    slideKey: "slide_18_silver_club",
    countKey: "silverClubMembers",
  },
]);

export function classifyClubTier(value: unknown): ClubTier | null {
  const count = parseLifetimeSponsorships(value);
  if (count === null) return null;
  return CLUB_TIERS.find((tier) => count >= tier.min) ?? null;
}

export function parseLifetimeSponsorships(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim().length === 0) return null;
  const count = Number(value);
  return Number.isFinite(count) ? count : null;
}

export function countClubTierValues(
  values: readonly unknown[],
): Record<ClubCountKey, number> {
  const counts: Record<ClubCountKey, number> = {
    silverClubMembers: 0,
    vilfredoClubMembers: 0,
    doubleDiamondClubMembers: 0,
    tripleDiamondClub: 0,
    fourDiamondsClub: 0,
  };

  for (const value of values) {
    const countKey = classifyClubTier(value)?.countKey;
    if (countKey) counts[countKey] += 1;
  }

  return counts;
}
```

- [ ] **Step 4: Replace the generator's inline table and assignment logic**

Add this import in `src/lib/ppt/generators/rules-based.ts` and delete the local `CLUB_TIERS` declaration:

```ts
import {
  CLUB_TIERS,
  classifyClubTier,
  parseLifetimeSponsorships,
} from "../rules/club-tiers";
```

Replace the lifetime-row qualification block with:

```ts
  for (const row of latestRawData) {
    const rawData = row.rawRowData as Record<string, unknown> | null;
    const lifetime = parseLifetimeSponsorships(rawData?.lifetimeSponsorships);
    if (lifetime === null || !classifyClubTier(lifetime)) continue;

    memberLifetimeCounts.push({
      memberId: row.memberId,
      name: `${row.member.firstName} ${row.member.lastName}`,
      subtitle: companyLine(row.member),
      count: lifetime,
      photo: resolvePhotoPath(row.member.profile?.memberPhotoUrl),
    });
  }
```

Replace the assignment loop with:

```ts
  const tierMembers = new Map<string, ClubMember[]>();

  for (const member of memberLifetimeCounts) {
    const tier = classifyClubTier(member.count);
    if (!tier) continue;
    const membersInTier = tierMembers.get(tier.key) ?? [];
    membersInTier.push(member);
    tierMembers.set(tier.key, membersInTier);
  }
```

Replace the emit loop with:

```ts
  for (const tier of CLUB_TIERS) {
    const tierMembersList = tierMembers.get(tier.key);
    if (!tierMembersList || tierMembersList.length === 0) continue;
    if (!tier.slideKey) {
      console.warn(
        `[ppt/rules-based] ${tierMembersList.length} member(s) qualify for "${tier.label}" ` +
          "but no Python slide config exists — add one in ppt-service/meeting_config.py to render.",
      );
      continue;
    }
    slides[tier.slideKey] = {
      title: tier.renderTitle,
      people: tierMembersList
        .sort((a, b) => b.count - a.count)
        .map((member) => ({
          name: member.name,
          role: member.subtitle,
          photo: member.photo,
        })),
    };
  }
```

Update the adjacent comments so they say only Gold is unsupported.

- [ ] **Step 5: Run focused tests and typecheck**

Run:

```powershell
node --test tests/unit/club-tier-classification.test.mjs
npx vitest run src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts
npx tsc --noEmit
```

Expected: both commands pass.

- [ ] **Step 6: Commit Task 1**

```powershell
git add src/lib/ppt/rules/club-tiers.ts src/lib/ppt/generators/rules-based.ts src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts tests/unit/club-tier-classification.test.mjs
git commit -m "feat(ppt): add Triple and Four Diamond tier rules"
```

---

### Task 2: Add the TypeScript catalog and Python renderer definitions

**Files:**

- Create: `tests/unit/triple-four-diamond-club-catalog.test.mjs`
- Create: `ppt-service/tests/test_meeting_config_triple_four_diamond.py`
- Modify: `src/lib/ppt-slides.ts:82-90`
- Modify: `ppt-service/meeting_config.py:472-525`

- [ ] **Step 1: Write the failing TypeScript catalog test**

Create `tests/unit/triple-four-diamond-club-catalog.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

const EXPECTED = [
  {
    id: "slide_20a_triple_diamond_club",
    label: "Triple Diamond Club Members (18-23 lifetime sponsors)",
  },
  {
    id: "slide_20b_four_diamonds_club",
    label: "Four Diamonds Club Members (24+ lifetime sponsors)",
  },
];

for (const expected of EXPECTED) {
  test(`${expected.id} has the canonical catalog contract`, () => {
    const spec = SLIDE_SPEC_MAP.get(expected.id);
    assert.ok(spec);
    assert.equal(spec.label, expected.label);
    assert.equal(spec.type, "RULES_BASED");
    assert.equal(spec.section, "Clubs & Recognition");
    assert.equal(spec.templateKey, "multi_person");
  });
}

test("catalog order is Double, Triple, Four, Green", () => {
  const ids = SLIDE_CATALOG.map((slide) => slide.id);
  const doubleIndex = ids.indexOf("slide_20_double_diamond_club");
  assert.notEqual(doubleIndex, -1);
  assert.deepEqual(ids.slice(doubleIndex, doubleIndex + 4), [
    "slide_20_double_diamond_club",
    "slide_20a_triple_diamond_club",
    "slide_20b_four_diamonds_club",
    "slide_21_green_smiley",
  ]);
});
```

- [ ] **Step 2: Write the failing Python config and rendering tests**

Create `ppt-service/tests/test_meeting_config_triple_four_diamond.py`:

```py
import os
import sys

from pptx import Presentation

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from meeting_config import MEETING_SLIDES
from slide_templates import TEMPLATE_MAP
from theme import THEME_PATH


EXPECTED = {
    "slide_20a_triple_diamond_club": {
        "label": "Triple Diamond Club Members (18-23 lifetime sponsors)",
        "title": "Triple Diamond Club",
        "order": 20.1,
    },
    "slide_20b_four_diamonds_club": {
        "label": "Four Diamonds Club Members (24+ lifetime sponsors)",
        "title": "Four Diamonds Club",
        "order": 20.2,
    },
}


def _field(entry, key):
    return next(field for field in entry["fields"] if field["key"] == key)


def _new_presentation():
    return Presentation(THEME_PATH)


def test_diamond_config_contracts():
    ids = [entry["id"] for entry in MEETING_SLIDES]
    catalog_by_id = {entry["id"]: entry for entry in MEETING_SLIDES}

    for slide_id, expected in EXPECTED.items():
        assert ids.count(slide_id) == 1
        entry = catalog_by_id[slide_id]
        assert entry["label"] == expected["label"]
        assert entry["order"] == expected["order"]
        assert entry["section"] == "Clubs & Recognition"
        assert entry["template"] == "multi_person"
        assert _field(entry, "title")["default"] == expected["title"]
        people = _field(entry, "people")
        assert people["type"] == "person_list"
        assert people["count"] == 8
        assert people["person_fields"] == ["name", "role", "photo"]


def test_diamond_config_selects_a_renderable_multi_person_template():
    catalog_by_id = {entry["id"]: entry for entry in MEETING_SLIDES}

    for slide_id, expected in EXPECTED.items():
        entry = catalog_by_id[slide_id]
        presentation = _new_presentation()
        TEMPLATE_MAP[entry["template"]](presentation, {
            "title": expected["title"],
            "people": [{"name": "Test Member", "role": "Test Role", "photo": ""}],
        })
        assert len(presentation.slides) == 1
        slide = presentation.slides[0]
        assert any(
            expected["title"] in shape.text
            for shape in slide.shapes
            if hasattr(shape, "text")
        )
```

- [ ] **Step 3: Run both tests and confirm the missing-definition failures**

Run:

```powershell
node --test tests/unit/triple-four-diamond-club-catalog.test.mjs
python -m pytest ppt-service/tests/test_meeting_config_triple_four_diamond.py -q
```

Expected: Node fails because both catalog entries are absent; Pytest fails because both meeting-config IDs are absent.

- [ ] **Step 4: Add the TypeScript catalog entries**

Insert immediately after `slide_20_double_diamond_club` in `src/lib/ppt-slides.ts`:

```ts
  { id: "slide_20a_triple_diamond_club", label: "Triple Diamond Club Members (18-23 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_20b_four_diamonds_club", label: "Four Diamonds Club Members (24+ lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
```

- [ ] **Step 5: Add both Python meeting-config entries**

Insert immediately after the Double Diamond definition in `ppt-service/meeting_config.py`:

```py
    {
        "id": "slide_20a_triple_diamond_club",
        "order": 20.1,
        "label": "Triple Diamond Club Members (18-23 lifetime sponsors)",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Triple Diamond Club"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_20b_four_diamonds_club",
        "order": 20.2,
        "label": "Four Diamonds Club Members (24+ lifetime sponsors)",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Four Diamonds Club"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
```

- [ ] **Step 6: Run focused catalog and Python tests**

```powershell
node --test tests/unit/club-recognition-slides-in-catalog.test.mjs tests/unit/triple-four-diamond-club-catalog.test.mjs
python -m pytest ppt-service/tests/test_meeting_config_triple_four_diamond.py -q
```

Expected: all focused tests pass, including the historic three-club catalog test.

- [ ] **Step 7: Commit Task 2**

```powershell
git add src/lib/ppt-slides.ts ppt-service/meeting_config.py tests/unit/triple-four-diamond-club-catalog.test.mjs ppt-service/tests/test_meeting_config_triple_four_diamond.py
git commit -m "feat(ppt): add Diamond club slide definitions"
```

---

### Task 3: Seed every existing chapter with a preflighted idempotent migration

**Files:**

- Create: `prisma/migrations/20260811_add_triple_four_diamond_club_slides/migration.sql`
- Create: `tests/unit/triple-four-diamond-club-migration.test.mjs`

- [ ] **Step 1: Write the failing static migration contract test**

Create `tests/unit/triple-four-diamond-club-migration.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migrationPath = join(
  here,
  "..",
  "..",
  "prisma",
  "migrations",
  "20260811_add_triple_four_diamond_club_slides",
  "migration.sql",
);

test("Diamond migration preflights partial chapters before mutation", () => {
  const sql = readFileSync(migrationPath, "utf8");
  const firstUpdate = sql.indexOf('UPDATE "SlideDefinition"');
  const partialGuard = sql.indexOf("Partial Diamond club seed");
  const anchorGuard = sql.indexOf("missing slide_20_double_diamond_club");
  assert.match(sql, /DO \$\$/);
  assert.ok(partialGuard >= 0 && partialGuard < firstUpdate);
  assert.ok(anchorGuard >= 0 && anchorGuard < firstUpdate);
  assert.match(sql, /HAVING COUNT\(sd\."slideKey"\) = 1/);

  const insertionLoop = sql.slice(sql.indexOf("FOR chap IN"));
  assert.match(insertionLoop, /WHERE NOT EXISTS/);
  assert.match(insertionLoop, /slide_20a_triple_diamond_club/);
  assert.match(insertionLoop, /slide_20b_four_diamonds_club/);
});

test("Diamond migration preserves order and inserts the exact rows", () => {
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /"displayOrder" = "displayOrder" \+ 2/);
  assert.match(sql, /"displayOrder" > double_order/);
  assert.match(sql, /"slideKey" NOT IN/);
  assert.match(sql, /slide_20a_triple_diamond_club/);
  assert.match(sql, /Triple Diamond Club Members \(18-23 lifetime sponsors\)/);
  assert.match(sql, /slide_20b_four_diamonds_club/);
  assert.match(sql, /Four Diamonds Club Members \(24\+ lifetime sponsors\)/);
  assert.match(sql, /double_order \+ target\.order_offset/);
  assert.match(sql, /'RULES_BASED'::"SlideType"/);
  assert.match(sql, /'multi_person'/);
  assert.match(sql, /true,\s*false,\s*'\{\}'::jsonb/s);
  assert.match(sql, /ON CONFLICT \("chapterId", "slideKey"\) DO NOTHING/);
});

test("Diamond migration does not mutate member, activity, or score tables", () => {
  const sql = readFileSync(migrationPath, "utf8");
  assert.doesNotMatch(
    sql,
    /(?:UPDATE|INSERT INTO|DELETE FROM)\s+"(?:Member|RawActivityData|MonthlyScore)"/i,
  );
});
```

- [ ] **Step 2: Run the migration test and confirm the missing-file failure**

```powershell
node --test tests/unit/triple-four-diamond-club-migration.test.mjs
```

Expected: FAIL with `ENOENT` for the new migration.

- [ ] **Step 3: Implement the migration as one atomic `DO` block**

Create `prisma/migrations/20260811_add_triple_four_diamond_club_slides/migration.sql`:

```sql
-- Add Triple Diamond and Four Diamonds immediately after Double Diamond.
-- Complete chapters are no-ops. Partial chapters fail globally before any
-- displayOrder is changed so the migration never guesses at recovery order.

DO $$
DECLARE
  partial_chap RECORD;
  missing_anchor_chap RECORD;
  chap RECORD;
  double_order INTEGER;
BEGIN
  SELECT
    c.id,
    c.slug,
    COUNT(sd."slideKey")::INTEGER AS target_count
  INTO partial_chap
  FROM "Chapter" c
  LEFT JOIN "SlideDefinition" sd
    ON sd."chapterId" = c.id
   AND sd."slideKey" IN (
     'slide_20a_triple_diamond_club',
     'slide_20b_four_diamonds_club'
   )
  GROUP BY c.id, c.slug
  HAVING COUNT(sd."slideKey") = 1
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Partial Diamond club seed in chapter % (%): expected 0 or 2 target rows, found %',
      partial_chap.id,
      partial_chap.slug,
      partial_chap.target_count;
  END IF;

  SELECT c.id, c.slug
  INTO missing_anchor_chap
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1
    FROM "SlideDefinition" target
    WHERE target."chapterId" = c.id
      AND target."slideKey" IN (
        'slide_20a_triple_diamond_club',
        'slide_20b_four_diamonds_club'
      )
  )
    AND NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" anchor
      WHERE anchor."chapterId" = c.id
        AND anchor."slideKey" = 'slide_20_double_diamond_club'
    )
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Chapter % (%) is missing slide_20_double_diamond_club; cannot place Diamond club slides',
      missing_anchor_chap.id,
      missing_anchor_chap.slug;
  END IF;

  FOR chap IN
    SELECT c.id, c.slug
    FROM "Chapter" c
    WHERE NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" target
      WHERE target."chapterId" = c.id
        AND target."slideKey" IN (
          'slide_20a_triple_diamond_club',
          'slide_20b_four_diamonds_club'
        )
    )
    ORDER BY c.id
  LOOP
    SELECT anchor."displayOrder"
    INTO STRICT double_order
    FROM "SlideDefinition" anchor
    WHERE anchor."chapterId" = chap.id
      AND anchor."slideKey" = 'slide_20_double_diamond_club';

    UPDATE "SlideDefinition"
    SET
      "displayOrder" = "displayOrder" + 2,
      "updatedAt" = NOW()
    WHERE "chapterId" = chap.id
      AND "displayOrder" > double_order
      AND "slideKey" NOT IN (
        'slide_20a_triple_diamond_club',
        'slide_20b_four_diamonds_club'
      );

    INSERT INTO "SlideDefinition" (
      "id",
      "chapterId",
      "slideKey",
      "label",
      "slideType",
      "section",
      "templateKey",
      "displayOrder",
      "isEnabled",
      "isCustom",
      "config",
      "createdAt",
      "updatedAt"
    )
    SELECT
      gen_random_uuid(),
      chap.id,
      target.slide_key,
      target.label,
      'RULES_BASED'::"SlideType",
      'Clubs & Recognition',
      'multi_person',
      double_order + target.order_offset,
      true,
      false,
      '{}'::jsonb,
      NOW(),
      NOW()
    FROM (VALUES
      (
        'slide_20a_triple_diamond_club',
        'Triple Diamond Club Members (18-23 lifetime sponsors)',
        1
      ),
      (
        'slide_20b_four_diamonds_club',
        'Four Diamonds Club Members (24+ lifetime sponsors)',
        2
      )
    ) AS target(slide_key, label, order_offset)
    ON CONFLICT ("chapterId", "slideKey") DO NOTHING;
  END LOOP;
END $$;
```

- [ ] **Step 4: Run the static migration contract and Prisma schema checks**

```powershell
node --test tests/unit/triple-four-diamond-club-migration.test.mjs
npx prisma validate
```

Expected: both commands pass. These checks validate the migration's static contract and the Prisma schema; they do not parse or execute the SQL.

- [ ] **Step 5: Execute the migration twice against an isolated disposable PostgreSQL database**

Use a fixed, task-specific container and database URL. The `finally` block removes only the container created by this check and restores the process's original `DATABASE_URL` state.

```powershell
$diamondContainer = 'kronos-diamond-migration-check'
$existingDiamondContainer = docker ps -a --format '{{.Names}}' | Where-Object { $_ -eq $diamondContainer }
if ($existingDiamondContainer) {
  throw "Refusing to reuse existing container $diamondContainer"
}
$hadOriginalDatabaseUrl = Test-Path Env:DATABASE_URL
$originalDatabaseUrl = $env:DATABASE_URL
$diamondContainerCreated = $false

try {
  docker run --detach --name $diamondContainer --env POSTGRES_PASSWORD=diamond_check_only --publish 127.0.0.1:55432:5432 postgres:16-alpine | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not create the disposable PostgreSQL container'
  }
  $diamondContainerCreated = $true

  $diamondReady = $false
  for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
    docker exec $diamondContainer pg_isready -U postgres | Out-Null
    if ($LASTEXITCODE -eq 0) {
      $diamondReady = $true
      break
    }
    Start-Sleep -Seconds 1
  }
  if (-not $diamondReady) {
    throw 'Disposable PostgreSQL did not become ready'
  }

  $env:DATABASE_URL = 'postgresql://postgres:diamond_check_only@127.0.0.1:55432/postgres?schema=public'
  npx prisma db push --skip-generate
  if ($LASTEXITCODE -ne 0) {
    throw 'prisma db push failed against the disposable database'
  }

  $diamondFixture = @'
INSERT INTO "Chapter" ("id", "name", "slug", "createdAt", "updatedAt")
VALUES ('diamond-check', 'Diamond Check', 'diamond-check', NOW(), NOW());

INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "createdAt", "updatedAt"
) VALUES
  (
    'diamond-check-double', 'diamond-check',
    'slide_20_double_diamond_club', 'Double Diamond Club Members',
    'RULES_BASED', 'Clubs & Recognition', 'multi_person', 20, NOW(), NOW()
  ),
  (
    'diamond-check-green', 'diamond-check',
    'slide_21_green_smiley', 'Green Smiley Members',
    'RULES_BASED', 'Clubs & Recognition', 'multi_person', 21, NOW(), NOW()
  );
'@
  $diamondFixture | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not seed the disposable migration fixture'
  }

  $migrationPath = 'prisma/migrations/20260811_add_triple_four_diamond_club_slides/migration.sql'
  Get-Content -Raw -LiteralPath $migrationPath | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) {
    throw 'Diamond migration failed on its first disposable execution'
  }

  $diamondRows = docker exec $diamondContainer psql -At -U postgres -d postgres -c 'SELECT "slideKey" || ''|'' || "displayOrder" FROM "SlideDefinition" WHERE "chapterId" = ''diamond-check'' ORDER BY "displayOrder";'
  $expectedDiamondRows = @(
    'slide_20_double_diamond_club|20',
    'slide_20a_triple_diamond_club|21',
    'slide_20b_four_diamonds_club|22',
    'slide_21_green_smiley|23'
  ) -join [Environment]::NewLine
  if (($diamondRows -join [Environment]::NewLine).Trim() -ne $expectedDiamondRows) {
    throw "Unexpected Diamond ordering after migration: $diamondRows"
  }

  Get-Content -Raw -LiteralPath $migrationPath | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) {
    throw 'Diamond migration was not idempotent on its second execution'
  }

  $diamondRowsAfterRerun = docker exec $diamondContainer psql -At -U postgres -d postgres -c 'SELECT "slideKey" || ''|'' || "displayOrder" FROM "SlideDefinition" WHERE "chapterId" = ''diamond-check'' ORDER BY "displayOrder";'
  if (($diamondRowsAfterRerun -join [Environment]::NewLine).Trim() -ne $expectedDiamondRows) {
    throw "Diamond ordering changed on the idempotent rerun: $diamondRowsAfterRerun"
  }

  $partialFixture = @'
INSERT INTO "Chapter" ("id", "name", "slug", "createdAt", "updatedAt") VALUES
  ('eligible-before-partial', 'Eligible Before Partial', 'eligible-before-partial', NOW(), NOW()),
  ('partial-check', 'Partial Check', 'partial-check', NOW(), NOW());

INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "createdAt", "updatedAt"
) VALUES
  ('eligible-double', 'eligible-before-partial', 'slide_20_double_diamond_club', 'Double', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 20, NOW(), NOW()),
  ('eligible-green', 'eligible-before-partial', 'slide_21_green_smiley', 'Green', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 21, NOW(), NOW()),
  ('partial-double', 'partial-check', 'slide_20_double_diamond_club', 'Double', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 20, NOW(), NOW()),
  ('partial-triple', 'partial-check', 'slide_20a_triple_diamond_club', 'Triple', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 21, NOW(), NOW()),
  ('partial-green', 'partial-check', 'slide_21_green_smiley', 'Green', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 22, NOW(), NOW());
'@
  $partialFixture | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not seed the partial-state fixture'
  }

  Get-Content -Raw -LiteralPath $migrationPath | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -eq 0) {
    throw 'Diamond migration accepted an invalid one-target partial chapter'
  }

  $eligibleAfterPartialFailure = docker exec $diamondContainer psql -At -U postgres -d postgres -c 'SELECT COUNT(*) FILTER (WHERE "slideKey" IN (''slide_20a_triple_diamond_club'', ''slide_20b_four_diamonds_club'')) || ''|'' || MAX("displayOrder") FILTER (WHERE "slideKey" = ''slide_21_green_smiley'') FROM "SlideDefinition" WHERE "chapterId" = ''eligible-before-partial'';'
  if ($eligibleAfterPartialFailure.Trim() -ne '0|21') {
    throw "Partial-state preflight mutated another chapter: $eligibleAfterPartialFailure"
  }

  docker exec $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'DELETE FROM "Chapter" WHERE id IN (''eligible-before-partial'', ''partial-check'');' | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not clear the partial-state fixtures'
  }

  $anchorFixture = @'
INSERT INTO "Chapter" ("id", "name", "slug", "createdAt", "updatedAt") VALUES
  ('eligible-before-anchor', 'Eligible Before Anchor', 'eligible-before-anchor', NOW(), NOW()),
  ('missing-anchor-check', 'Missing Anchor Check', 'missing-anchor-check', NOW(), NOW());

INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "createdAt", "updatedAt"
) VALUES
  ('anchor-eligible-double', 'eligible-before-anchor', 'slide_20_double_diamond_club', 'Double', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 20, NOW(), NOW()),
  ('anchor-eligible-green', 'eligible-before-anchor', 'slide_21_green_smiley', 'Green', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 21, NOW(), NOW()),
  ('anchor-missing-green', 'missing-anchor-check', 'slide_21_green_smiley', 'Green', 'RULES_BASED', 'Clubs & Recognition', 'multi_person', 21, NOW(), NOW());
'@
  $anchorFixture | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not seed the missing-anchor fixture'
  }

  Get-Content -Raw -LiteralPath $migrationPath | docker exec -i $diamondContainer psql -v ON_ERROR_STOP=1 -U postgres -d postgres
  if ($LASTEXITCODE -eq 0) {
    throw 'Diamond migration accepted a chapter without the Double Diamond anchor'
  }

  $eligibleAfterAnchorFailure = docker exec $diamondContainer psql -At -U postgres -d postgres -c 'SELECT COUNT(*) FILTER (WHERE "slideKey" IN (''slide_20a_triple_diamond_club'', ''slide_20b_four_diamonds_club'')) || ''|'' || MAX("displayOrder") FILTER (WHERE "slideKey" = ''slide_21_green_smiley'') FROM "SlideDefinition" WHERE "chapterId" = ''eligible-before-anchor'';'
  if ($eligibleAfterAnchorFailure.Trim() -ne '0|21') {
    throw "Missing-anchor preflight mutated another chapter: $eligibleAfterAnchorFailure"
  }
} finally {
  if ($hadOriginalDatabaseUrl) {
    $env:DATABASE_URL = $originalDatabaseUrl
  } else {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  }
  if ($diamondContainerCreated) {
    docker rm --force $diamondContainer | Out-Null
  }
}
```

Expected: the SQL inserts and orders the zero-target fixture, the second run is a no-op, a one-target chapter fails before another eligible chapter changes, and a missing-anchor chapter also fails before another eligible chapter changes. If the PostgreSQL image is not already local and the sandbox blocks the pull, request approval for that exact Docker image pull. Do not substitute a development or production database.

- [ ] **Step 6: Commit Task 3**

```powershell
git add prisma/migrations/20260811_add_triple_four_diamond_club_slides/migration.sql tests/unit/triple-four-diamond-club-migration.test.mjs
git commit -m "feat(db): seed Diamond club slides"
```

---

### Task 4: Align health counts and notes with the shared exclusive ranges

**Files:**

- Create: `src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts`
- Modify: `src/lib/ppt/rules-based-counts.ts:1-37`
- Modify: `src/lib/ppt/rules-based-counts.ts:94-149`
- Modify: `src/lib/ppt/rules-based-counts.ts:241-259`
- Modify: `src/lib/ppt/slide-health.mjs:24-35`
- Modify: `tests/unit/slide-health.test.mjs:55-108`

- [ ] **Step 1: Write the failing loader integration tests**

Create `src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts`:

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    rawActivityData: { findMany: vi.fn() },
    member: { findMany: vi.fn() },
    monthlyScore: { findFirst: vi.fn(), findMany: vi.fn() },
    memberProfile: { count: vi.fn() },
  },
}));

vi.mock("../rules/consecutive-green-members", () => ({
  filterConsecutiveGreenMembers: vi.fn().mockReturnValue([]),
}));
vi.mock("../rules/previous-calendar-month", () => ({
  previousCalendarMonth: vi.fn().mockReturnValue("2026-07"),
}));
vi.mock("../rules/top-by-metric", () => ({
  topByMetric: vi.fn().mockReturnValue([]),
}));

import { prisma } from "@/lib/prisma";
import { loadRulesBasedCounts } from "../rules-based-counts";

const CHAPTER_ID = "chapter-1";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.monthlyScore.findFirst).mockResolvedValue({
    month: "2026-08",
  } as never);
  vi.mocked(prisma.monthlyScore.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.member.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.memberProfile.count).mockResolvedValue(0);
});

describe("loadRulesBasedCounts club tiers", () => {
  it("partitions 4-5, 8-11, 12-17, 18-23, and 24+ exclusively", async () => {
    vi.mocked(prisma.rawActivityData.findMany)
      .mockResolvedValueOnce(
        [4, 5, 6, 7, 8, 11, 12, 17, 18, 23, 24].map(
          (lifetimeSponsorships) => ({ rawRowData: { lifetimeSponsorships } }),
        ) as never,
      )
      .mockResolvedValue([] as never);

    await expect(loadRulesBasedCounts(CHAPTER_ID)).resolves.toMatchObject({
      silverClubMembers: 2,
      vilfredoClubMembers: 2,
      doubleDiamondClubMembers: 2,
      tripleDiamondClub: 2,
      fourDiamondsClub: 1,
      clubTierNote: "",
    });

    const clubWhere = vi.mocked(prisma.rawActivityData.findMany).mock.calls[0][0]?.where;
    expect(clubWhere).not.toHaveProperty("member");
  });

  it.each([
    ["absent", {}],
    ["blank", { lifetimeSponsorships: "" }],
    ["non-numeric", { lifetimeSponsorships: "not-a-number" }],
  ])("keeps all counts at zero and requests a worker refresh when lifetime data is %s", async (_case, rawRowData) => {
    vi.mocked(prisma.rawActivityData.findMany)
      .mockResolvedValueOnce([{ rawRowData }] as never)
      .mockResolvedValue([] as never);

    await expect(loadRulesBasedCounts(CHAPTER_ID)).resolves.toMatchObject({
      silverClubMembers: 0,
      vilfredoClubMembers: 0,
      doubleDiamondClubMembers: 0,
      tripleDiamondClub: 0,
      fourDiamondsClub: 0,
      clubTierNote: expect.stringMatching(/re-run worker fetch/),
    });
  });
});
```

- [ ] **Step 2: Add failing health-map cases**

Append these cases to `tests/unit/slide-health.test.mjs`:

```js
test("RULES_BASED Silver empty note identifies 4-5", () => {
  const result = computeSlideStatus(slide({
    slideId: "slide_18_silver_club",
    type: "RULES_BASED",
    rulesBasedCounts: { silverClubMembers: 0, clubTierNote: "" },
  }));
  assert.equal(result.status, "NO_DATA");
  assert.match(result.issue, /4-5/);
});

test("RULES_BASED Double Diamond empty note identifies 12-17", () => {
  const result = computeSlideStatus(slide({
    slideId: "slide_20_double_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { doubleDiamondClubMembers: 0, clubTierNote: "" },
  }));
  assert.equal(result.status, "NO_DATA");
  assert.match(result.issue, /12-17/);
});

test("RULES_BASED Triple Diamond reports NO_DATA at zero and OK above zero", () => {
  const empty = computeSlideStatus(slide({
    slideId: "slide_20a_triple_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { tripleDiamondClub: 0, clubTierNote: "" },
  }));
  const populated = computeSlideStatus(slide({
    slideId: "slide_20a_triple_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { tripleDiamondClub: 1, clubTierNote: "" },
  }));
  assert.equal(empty.status, "NO_DATA");
  assert.match(empty.issue, /18-23/);
  assert.equal(populated.status, "OK");
});

test("RULES_BASED Four Diamonds reports NO_DATA at zero and OK above zero", () => {
  const empty = computeSlideStatus(slide({
    slideId: "slide_20b_four_diamonds_club",
    type: "RULES_BASED",
    rulesBasedCounts: { fourDiamondsClub: 0, clubTierNote: "" },
  }));
  const populated = computeSlideStatus(slide({
    slideId: "slide_20b_four_diamonds_club",
    type: "RULES_BASED",
    rulesBasedCounts: { fourDiamondsClub: 1, clubTierNote: "" },
  }));
  assert.equal(empty.status, "NO_DATA");
  assert.match(empty.issue, /24\+/);
  assert.equal(populated.status, "OK");
});
```

- [ ] **Step 3: Run the focused tests and confirm the count/map failures**

```powershell
npx vitest run src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts
node --test tests/unit/slide-health.test.mjs
```

Expected: Vitest fails because the loader does not return the new fields and still counts 18+ as Double; Node fails because the new health-map entries and corrected notes are absent.

- [ ] **Step 4: Extend `RulesBasedCounts` and use the shared counter**

Add this import to `src/lib/ppt/rules-based-counts.ts`:

```ts
import {
  countClubTierValues,
  parseLifetimeSponsorships,
} from "./rules/club-tiers";
```

Replace the five club-related type fields with:

```ts
  silverClubMembers: number; // slide_18_silver_club (4-5)
  vilfredoClubMembers: number; // slide_19_vilfredo_club (8-11)
  doubleDiamondClubMembers: number; // slide_20_double_diamond_club (12-17)
  tripleDiamondClub: number; // slide_20a_triple_diamond_club (18-23)
  fourDiamondsClub: number; // slide_20b_four_diamonds_club (24+)
  clubTierNote: string;
```

Add `tripleDiamondClub: 0` and `fourDiamondsClub: 0` to the no-latest-month return.

Replace the existing manual club counter with:

```ts
  let rowsWithKey = 0;
  let rowsWithUsableLifetime = 0;
  const lifetimeValues: unknown[] = [];
  for (const row of rawRows) {
    const rawData = row.rawRowData as Record<string, unknown> | null;
    if (rawData && "lifetimeSponsorships" in rawData) {
      rowsWithKey += 1;
      const lifetime = parseLifetimeSponsorships(rawData.lifetimeSponsorships);
      if (lifetime !== null) {
        rowsWithUsableLifetime += 1;
        lifetimeValues.push(lifetime);
      }
    }
  }

  const {
    silverClubMembers,
    vilfredoClubMembers,
    doubleDiamondClubMembers,
    tripleDiamondClub,
    fourDiamondsClub,
  } = countClubTierValues(lifetimeValues);

  let clubTierNote = "";
  if (rawRows.length === 0) {
    clubTierNote = `No MONTHLY raw data for ${latestMonth.month}`;
  } else if (rowsWithKey === 0) {
    clubTierNote = "lifetimeSponsorships key absent in raw data — re-run worker fetch";
  } else if (rowsWithUsableLifetime === 0) {
    clubTierNote = "lifetimeSponsorships values blank or non-numeric — re-run worker fetch";
  }
```

Add `tripleDiamondClub` and `fourDiamondsClub` beside the existing club counts in the final return.

- [ ] **Step 5: Add the exact health-map entries and notes**

Replace the club block in `src/lib/ppt/slide-health.mjs` with:

```js
  slide_18_silver_club: (c) => ({
    count: c.silverClubMembers ?? 0,
    note: (c.silverClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 4-5 lifetime sponsorships range")
      : "",
  }),
  slide_19_vilfredo_club: (c) => ({
    count: c.vilfredoClubMembers ?? 0,
    note: (c.vilfredoClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 8-11 lifetime sponsorships range")
      : "",
  }),
  slide_20_double_diamond_club: (c) => ({
    count: c.doubleDiamondClubMembers ?? 0,
    note: (c.doubleDiamondClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 12-17 lifetime sponsorships range")
      : "",
  }),
  slide_20a_triple_diamond_club: (c) => ({
    count: c.tripleDiamondClub ?? 0,
    note: (c.tripleDiamondClub ?? 0) === 0
      ? (c.clubTierNote || "No members in 18-23 lifetime sponsorships range")
      : "",
  }),
  slide_20b_four_diamonds_club: (c) => ({
    count: c.fourDiamondsClub ?? 0,
    note: (c.fourDiamondsClub ?? 0) === 0
      ? (c.clubTierNote || "No members with 24+ lifetime sponsorships")
      : "",
  }),
```

- [ ] **Step 6: Run the focused loader, health, and cutoff regressions**

```powershell
npx vitest run src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts
node --test tests/unit/club-tier-classification.test.mjs tests/unit/slide-health.test.mjs
```

Expected: all tests pass, and the cutoff test still observes four raw-data queries.

- [ ] **Step 7: Commit Task 4**

```powershell
git add src/lib/ppt/rules-based-counts.ts src/lib/ppt/slide-health.mjs src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts tests/unit/slide-health.test.mjs
git commit -m "feat(ppt): align Diamond club health counts"
```

---

### Task 5: Prove Diamond slide numbering has no gap

**Files:**

- Modify: `tests/unit/slide-numbering.test.mjs:151-166`
- No production numbering code change is expected.

- [ ] **Step 1: Add the Diamond numbering regression**

Append to `tests/unit/slide-numbering.test.mjs`:

```js
test("empty Triple consumes no position while populated Four consumes one", () => {
  const result = computeSlideNumberingPure(
    [
      { slideKey: "slide_20_double_diamond_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_20a_triple_diamond_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_20b_four_diamonds_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_21_green_smiley", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
    ],
    {
      slide_20_double_diamond_club: 1,
      slide_20a_triple_diamond_club: 0,
      slide_20b_four_diamonds_club: 1,
      slide_21_green_smiley: 1,
    },
  );

  assert.deepEqual(result.slide_20_double_diamond_club, { start: 1, end: 1 });
  assert.deepEqual(result.slide_20a_triple_diamond_club, { start: 0, end: 0 });
  assert.deepEqual(result.slide_20b_four_diamonds_club, { start: 2, end: 2 });
  assert.deepEqual(result.slide_21_green_smiley, { start: 3, end: 3 });
});
```

- [ ] **Step 2: Run the numbering tests**

```powershell
node --test tests/unit/slide-numbering.test.mjs tests/unit/slide-numbering-rules-based-count.test.mjs
```

Expected: PASS without editing `src/lib/ppt/slide-numbering.mjs` or `src/lib/ppt/slide-numbering.ts`; the health-map additions from Task 4 make the typed caller return zero or one correctly.

- [ ] **Step 3: Commit Task 5**

```powershell
git add tests/unit/slide-numbering.test.mjs
git commit -m "test(ppt): lock Diamond club slide numbering"
```

---

### Task 6: Suppress empty Diamond slides from every final payload

**Files:**

- Create: `src/lib/ppt/diamond-club-visibility.mjs`
- Create: `src/lib/ppt/diamond-club-visibility.ts`
- Create: `tests/unit/diamond-club-visibility.test.mjs`
- Create: `tests/unit/diamond-club-empty-suppression-wiring.test.mjs`
- Modify: `src/app/api/ppt/auto-generate/route.ts:500-535`
- Modify: `src/app/api/ppt/generate-bundle/route.ts:15-95`
- Modify: `src/app/api/ppt/route.ts:1-60`
- Modify: `src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts:89-286`

- [ ] **Step 1: Write the failing pure helper test**

Create `tests/unit/diamond-club-visibility.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyDiamondClubPayloadVisibility,
  shouldSuppressEmptyDiamondClubSlide,
} from "../../src/lib/ppt/diamond-club-visibility.mjs";

const TRIPLE = "slide_20a_triple_diamond_club";
const FOUR = "slide_20b_four_diamonds_club";

for (const slideKey of [TRIPLE, FOUR]) {
  test(`${slideKey} suppresses every empty or malformed final payload`, () => {
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, undefined), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, null), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, "invalid"), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { title: "Diamond" }), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { people: "invalid" }), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { people: [] }), true);
  });

  test(`${slideKey} keeps a non-empty manual people payload`, () => {
    assert.equal(
      shouldSuppressEmptyDiamondClubSlide(slideKey, {
        people: [{ name: "Manual member" }],
      }),
      false,
    );
  });
}

test("empty payloads for every non-target slide remain untouched", () => {
  for (const slideKey of [
    "slide_18_silver_club",
    "slide_20_double_diamond_club",
    "slide_21b_5_consecutive_months",
    "slide_01_welcome",
  ]) {
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, {}), false);
  }
});

test("auto-deck enabled state uses the final people payload without affecting other rules", () => {
  assert.equal(
    applyDiamondClubPayloadVisibility(TRIPLE, true, { title: "Triple Diamond Club" }),
    false,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility(FOUR, true, {
      people: [{ name: "Manual member" }],
    }),
    true,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility("slide_21b_5_consecutive_months", true, {}),
    true,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility(FOUR, false, {
      people: [{ name: "Manual member" }],
    }),
    false,
  );
});
```

- [ ] **Step 2: Write the failing all-route wiring test**

Create `tests/unit/diamond-club-empty-suppression-wiring.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");

const ROUTES = [
  "src/app/api/ppt/auto-generate/route.ts",
  "src/app/api/ppt/generate-bundle/route.ts",
  "src/app/api/ppt/route.ts",
];

const readRoute = (route) => readFileSync(join(repoRoot, route), "utf8");

test("all three enabled-dictionary routes call the Diamond final-payload enabled-state helper", () => {
  for (const route of ROUTES) {
    const source = readRoute(route);
    assert.match(source, /from ["']@\/lib\/ppt\/diamond-club-visibility["']/);
    assert.match(source, /applyDiamondClubPayloadVisibility\s*\(/);
  }
});

test("auto-generate checks finalSlideData after generator and manual merging", () => {
  const source = readRoute(ROUTES[0]);
  assert.match(
    source,
    /applyDiamondClubPayloadVisibility\(\s*def\.slideKey,[\s\S]*?finalSlideData\s*,?\s*\)/,
  );
});

test("manual routes check the outgoing liveSlide rather than persisted config", () => {
  for (const route of ROUTES.slice(1)) {
    const source = readRoute(route);
    assert.match(
      source,
      /applyDiamondClubPayloadVisibility\(\s*def\.slideKey,[\s\S]*?liveSlide\s*,?\s*\)/,
    );
  }
});
```

- [ ] **Step 3: Run the tests and confirm the helper-module failure and absent-wiring assertions**

```powershell
node --test tests/unit/diamond-club-visibility.test.mjs tests/unit/diamond-club-empty-suppression-wiring.test.mjs
```

Expected: FAIL because the helper module and route wiring do not exist.

- [ ] **Step 4: Implement the pure helper and typed facade**

Create `src/lib/ppt/diamond-club-visibility.mjs`:

```js
export const DIAMOND_CLUB_SLIDE_KEYS = new Set([
  "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club",
]);

export function shouldSuppressEmptyDiamondClubSlide(slideKey, finalSlideData) {
  if (!DIAMOND_CLUB_SLIDE_KEYS.has(slideKey)) return false;

  const data =
    finalSlideData &&
    typeof finalSlideData === "object" &&
    !Array.isArray(finalSlideData)
      ? finalSlideData
      : {};

  return !Array.isArray(data.people) || data.people.length === 0;
}

export function applyDiamondClubPayloadVisibility(
  slideKey,
  isEnabled,
  finalSlideData,
) {
  return Boolean(isEnabled) &&
    !shouldSuppressEmptyDiamondClubSlide(slideKey, finalSlideData);
}
```

Create `src/lib/ppt/diamond-club-visibility.ts`:

```ts
import {
  DIAMOND_CLUB_SLIDE_KEYS as _DIAMOND_CLUB_SLIDE_KEYS,
  applyDiamondClubPayloadVisibility as _applyDiamondClubPayloadVisibility,
  shouldSuppressEmptyDiamondClubSlide as _shouldSuppressEmptyDiamondClubSlide,
} from "./diamond-club-visibility.mjs";

export const DIAMOND_CLUB_SLIDE_KEYS: ReadonlySet<string> =
  _DIAMOND_CLUB_SLIDE_KEYS;

export const shouldSuppressEmptyDiamondClubSlide: (
  slideKey: string,
  finalSlideData: unknown,
) => boolean = _shouldSuppressEmptyDiamondClubSlide;

export const applyDiamondClubPayloadVisibility: (
  slideKey: string,
  isEnabled: boolean,
  finalSlideData: unknown,
) => boolean = _applyDiamondClubPayloadVisibility;
```

- [ ] **Step 5: Wire the final-payload guard into auto-generate**

Import the helper in `src/app/api/ppt/auto-generate/route.ts`:

```ts
import { applyDiamondClubPayloadVisibility } from "@/lib/ppt/diamond-club-visibility";
```

Return the enabled state from `slideDefsForEnabled.map` as:

```ts
      return {
        slideKey: def.slideKey,
        isEnabled: applyDiamondClubPayloadVisibility(
          def.slideKey,
          def.isEnabled && !skipFromDeck,
          finalSlideData,
        ),
      };
```

- [ ] **Step 6: Wire the outgoing-payload guard into both manual routes**

Import `applyDiamondClubPayloadVisibility` in `src/app/api/ppt/generate-bundle/route.ts` and `src/app/api/ppt/route.ts`. Keep `cfg` for the asset check and pass `liveSlide` as the final outgoing payload.

For `generate-bundle`, return:

```ts
          return {
            slideKey: def.slideKey,
            isEnabled: applyDiamondClubPayloadVisibility(
              def.slideKey,
              def.isEnabled && !skipFromDeck,
              liveSlide,
            ),
          };
```

For `/api/ppt`, preserve the interleave-only check and return:

```ts
      const skipFromDeck =
        slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg) ||
        isInterleaveOnlySlide(def.slideKey, def.templateKey);
      return {
        slideKey: def.slideKey,
        isEnabled: applyDiamondClubPayloadVisibility(
          def.slideKey,
          def.isEnabled && !skipFromDeck,
          liveSlide,
        ),
      };
```

- [ ] **Step 7: Add route-level manual payload coverage**

Add this test inside the `generate-bundle` describe in `src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts`:

```ts
  it("suppresses empty Diamond data but keeps non-empty manual people and non-target slides", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_20a_triple_diamond_club", isEnabled: true, templateKey: "multi_person", config: {} },
      { slideKey: "slide_20b_four_diamonds_club", isEnabled: true, templateKey: "multi_person", config: {} },
      { slideKey: "slide_21b_5_consecutive_months", isEnabled: true, templateKey: "big_value", config: {} },
    ]);

    const spy = installFetchSpy();
    const request = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      slides: {
        slide_20a_triple_diamond_club: { title: "Triple Diamond Club", people: [] },
        slide_20b_four_diamonds_club: { title: "Four Diamonds Club", people: [{ name: "Manual member" }] },
        slide_21b_5_consecutive_months: {},
      },
      enabled: {},
    });

    const response = await bundlePOST(request);
    expect(response.status).toBe(200);
    const forwarded = spy.lastForwardedBody() as { enabled: Record<string, boolean> };
    expect(forwarded.enabled.slide_20a_triple_diamond_club).toBe(false);
    expect(forwarded.enabled.slide_20b_four_diamonds_club).toBe(true);
    expect(forwarded.enabled.slide_21b_5_consecutive_months).toBe(true);
  });
```

Add this test inside the `/api/ppt?action=generate-full` describe:

```ts
  it("suppresses a title-only Diamond payload before forwarding", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_20a_triple_diamond_club", isEnabled: true, templateKey: "multi_person", config: {} },
    ]);

    const spy = installFetchSpy();
    const request = makeJsonRequest(
      "http://localhost/api/ppt?action=generate-full",
      { slides: { slide_20a_triple_diamond_club: { title: "Triple Diamond Club" } }, enabled: {} },
    );

    const response = await pptPOST(request);
    expect(response.status).toBe(200);
    const forwarded = spy.lastForwardedBody() as { enabled: Record<string, boolean> };
    expect(forwarded.enabled.slide_20a_triple_diamond_club).toBe(false);
  });
```

Add this test inside the `/api/ppt?action=save` describe:

```ts
  it("persists an empty Diamond payload as disabled", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_20b_four_diamonds_club", isEnabled: true, templateKey: "multi_person", config: {} },
    ]);

    const spy = installFetchSpy();
    const request = makeJsonRequest(
      "http://localhost/api/ppt?action=save",
      { slides: { slide_20b_four_diamonds_club: { people: [] } }, enabled: {} },
    );

    const response = await pptPOST(request);
    expect(response.status).toBe(200);
    const forwarded = spy.lastForwardedBody() as { enabled: Record<string, boolean> };
    expect(forwarded.enabled.slide_20b_four_diamonds_club).toBe(false);
  });
```

- [ ] **Step 8: Run the focused guard and route regressions**

```powershell
node --test tests/unit/diamond-club-visibility.test.mjs tests/unit/diamond-club-empty-suppression-wiring.test.mjs tests/unit/r7-power-slot-bundle-fix.test.mjs tests/unit/r7-hotfix-standalone-suppress.test.mjs
npx vitest run src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts
npx tsc --noEmit
```

Expected: all pass. The R7 tests confirm the Power Slot and interleave-only behavior remains unchanged.

- [ ] **Step 9: Commit Task 6**

```powershell
git add src/lib/ppt/diamond-club-visibility.mjs src/lib/ppt/diamond-club-visibility.ts src/app/api/ppt/auto-generate/route.ts src/app/api/ppt/generate-bundle/route.ts src/app/api/ppt/route.ts src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts tests/unit/diamond-club-visibility.test.mjs tests/unit/diamond-club-empty-suppression-wiring.test.mjs
git commit -m "fix(ppt): suppress empty Diamond club slides"
```

---

### Task 7: Run the complete verification gate and prepare the merge request

**Files:**

- Verify: all files changed in Tasks 1-6
- Do not modify: `tests/unit/seed-role-defaults-silver-sponsors.test.mjs`

- [ ] **Step 1: Run every Diamond-targeted Node and Vitest test**

```powershell
node --test tests/unit/club-tier-classification.test.mjs tests/unit/triple-four-diamond-club-catalog.test.mjs tests/unit/triple-four-diamond-club-migration.test.mjs tests/unit/slide-health.test.mjs tests/unit/slide-numbering.test.mjs tests/unit/slide-numbering-rules-based-count.test.mjs tests/unit/diamond-club-visibility.test.mjs tests/unit/diamond-club-empty-suppression-wiring.test.mjs
npx vitest run src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts
```

Expected: every targeted test passes.

- [ ] **Step 2: Run Python and Prisma verification**

```powershell
python -m pytest ppt-service/tests/test_meeting_config_triple_four_diamond.py -q
python -m pytest ppt-service/tests -q
python -m compileall ppt-service
npx prisma validate
```

Expected: all commands pass.

- [ ] **Step 3: Run lint, typecheck, Vitest, and production build**

```powershell
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
```

Expected: all commands pass. The pre-change Vitest baseline was 1073 passing tests.

- [ ] **Step 4: Run the full Node suite and compare with the documented baseline**

```powershell
npm run test:node
```

Expected: the command remains non-green only because of exactly six assertions in `tests/unit/seed-role-defaults-silver-sponsors.test.mjs`, all expecting obsolete `sponsor_video_sequence` values instead of intentional `presenter_card` mappings. The pre-change baseline was 529 passed out of 535. The total test count will be higher after this feature, but the failure count must remain exactly six and every new Diamond test must pass. Stop and debug if any other test fails.

- [ ] **Step 5: Inspect the final diff and repository state**

```powershell
git diff --check gitlab/main...HEAD
git status --short --branch
git log --oneline gitlab/main..HEAD
```

Expected: `git diff --check` is silent; the worktree is clean; commits are limited to the approved design, plan, tier logic, slide definitions, migration, health/counting, numbering test, and empty-payload guard.

- [ ] **Step 6: Request code review before delivery**

Invoke `superpowers:requesting-code-review`. Resolve High and Medium findings with test-first follow-up commits. Rerun the affected focused tests and the complete verification gate after every material correction.

- [ ] **Step 7: Push the feature branch and open a merge request to `main`**

Use the globally configured GitLab credential without printing its value. The merge request description must include:

- Triple 18-23 and Four 24+ exclusive thresholds.
- No Gold slide and no membership-status filter change.
- Exact new slide keys and rendered titles.
- Migration preflight and idempotency behavior.
- Empty-tier suppression across all three routes.
- Full passing gates plus the separate six-failure Silver baseline note.
- Deployment instruction: do not generate a deck during mixed-version rollout.
- Rollback note: application rollback does not reverse the additive non-custom rows.

Stop after the merge request is created and report its URL. Do not merge without the user's explicit approval.

- [ ] **Step 8: After approved merge and a green deploy, perform production acceptance**

Verify, in this order:

1. The deploy job completed without rollback and `/api/health` is healthy.
2. Slide Manager shows Double, Triple, Four in that order under Clubs & Recognition.
3. Slide health reports Triple `NO_DATA` and Four `OK` against the then-current member data.
4. A newly generated deck has no Triple slide, exactly one Four slide, and no numbering gap.
5. The Four qualifier appears only in Four, not Double or Triple.

If the member list changes before deployment, replace the expected zero/one production counts with the then-current read-only verification while retaining the same threshold behavior.
