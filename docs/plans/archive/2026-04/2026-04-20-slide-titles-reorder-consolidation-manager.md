# Slide Titles, Reordering, Designation Consolidation & Slide Manager UX — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute task-by-task.
> Each implementation subagent: apply superpowers:test-driven-development + superpowers:verification-before-completion.
> Task C1 + C2 + C3 (slide manager UX) subagents: also invoke ui-ux-pro-max + frontend-design before coding.

**Goal:** Fix missing titles on recurring slides, switch Leadership Team/VH Lead off side_by_side, add Notable Networker/One Plus/Please-Keep-Phones-Silent, remove the static Networking Education title slide, reorder slides per user spec, consolidate Notable Networker + One Plus into a new "Achievements" designation, and upgrade the slide manager to support cross-section drag-and-drop + clone.

**Architecture:** Three independent parts executed sequentially on the same branch. Part A is pure config/code (Python + Node). Part B is a one-off DB migration. Part C is a React + API feature for `src/app/(dashboard)/slide-manager/`. Each commit is small, single-concern, reviewed, and deployed together at the end.

**Tech Stack:** Python + python-pptx (ppt-service), TypeScript + Next.js + Prisma + @dnd-kit (slide-manager), Postgres (prod DB).

**Branch:** `feat/data-driven-slides-fixes` (continue existing branch; HEAD is currently `b627b92`).

---

## Decisions (confirmed with user 2026-04-20)

| # | Area | Decision |
|---|------|----------|
| D1 | Leadership Team template | **`multi_person`** (grid of photos on one slide, not 9 separate slides). Applies to slide_11, slide_13, slide_14. |
| D2 | Notable Networker + One Plus consolidation | **Delete** both old RoleDefinitions from DB; create a new **`Achievements`** RoleDefinition. Template picks single_person or multi_person based on assigned member count (multi for 2+). |
| D3 | "Please Keep Phones on Silent" | **Image-only slide** (like Door Prizes / Dress to Impress — template=`image_slide`, title suppressed via `full_slide: true`). User uploads the image via UI. |
| D4 | New President Announcement after Green Smiley | **Skip**. User will clone an existing one via the new clone feature (Part C). |
| D5 | Networking Education | Prod shows two slides (position 41 = static "NETWORKING EDUCATION" title, position 42 = data-driven speaker). Config source: `slide_34_education_slot` produces the static one; `slide_35_networking_education` is the designation-linked one. **Delete `slide_34_education_slot` entirely.** |
| D6 | Slide Manager UX | Both features: cross-section drag-and-drop AND clone. |

---

## Slide ordering target (user spec)

| # | Slide | Current `order` | New `order` | Why |
|---|-------|-----------------|-------------|-----|
| 1 | slide_25_title_sponsor_2 | 25 | **8.5** | "Title Sponsor 2 after Chapter Partners (slide 8)" |
| 2 | slide_39_gold_sponsor_2 + slide_40_gold_sponsor_video | 39, 40 | **35.5, 35.6** | "Gold Sponsor after Networking Education (slide 35)" |
| 3 | slide_21b_5_consecutive_months | 21.5 | **64.5** | "5 Consecutive Months after 10th President Announcement (slide_64)" |
| 4 | slide_37_champions | 37 | **44.5** | "Champions after BNI Code of Ethics (slide_44)" |
| 5 | slide_91_please_keep_phones_silent (NEW) | — | **17.4** | "Please Keep Phones on Silent after Notable Networker" — but see Part A Task 3 for exact order calculation |

**Note on Title Sponsor 32/33:** user's text said "Title Sponsor 32 and 33 should come after Chapter Partners slide 8". In the rendered prod deck, slide32.xml ("Satva Gold Limited / Dhruv Shah") is the Title Sponsor content and slide33.xml is its video. The config source is `slide_25_title_sponsor_2` (`order=25`). Moving `order=8.5` reorders BOTH the Title Sponsor 2 slide AND its associated video slide that follows.

---

## Part A — Python/Node code + config (Tasks A1–A9)

### Task A1: Remove `no_title: "true"` from single_person buildSlideData

**Why:** Every recurring `single_person` DESIGNATION slide (President Announcement ×13, Title Sponsor ×2, Gold Sponsor ×2, Silver Sponsors ×2, Chapter Partners, Visitor Gifting Partners, Networking Education, Notable Networker, ST Announcement, Success Story, Mentor Coordinator, Extended LT member… and more) currently renders WITHOUT its title because `buildSlideData` short-circuits `title` by setting `no_title: "true"`.

**Files:**
- Modify: `src/lib/ppt/types.ts` (around line 116 — the `case "single_person":` block)

**Step 1: Locate and read the current case**

Current code:
```typescript
case "single_person": {
  const m = members[0];
  return m ? { name: fullName(m), subtitle: resolveSubtitle(m, roleName, displayMode), photo: photo(m), no_title: "true" } : {};
}
```

**Step 2: Remove the `no_title: "true"` property**

New code:
```typescript
case "single_person": {
  const m = members[0];
  return m ? { name: fullName(m), subtitle: resolveSubtitle(m, roleName, displayMode), photo: photo(m) } : {};
}
```

The meeting_config's `title` default (e.g. `"President Announcement"`) will now flow through and render at the top.

**Step 3: TDD verification script**

Create `scripts/_verify_a1.ts`:
```typescript
import { buildSlideData } from "../src/lib/ppt/types";
const mockMember = { id: "x", firstName: "A", lastName: "B", status: "ACTIVE", company: "C", category: "D", profile: null } as any;
const result = buildSlideData("single_person", [mockMember], "President", "ROLE_TITLE" as any);
console.log("Result:", result);
const hasNoTitle = "no_title" in result;
console.log(hasNoTitle ? "FAIL: no_title still set" : "PASS: no_title removed");
process.exit(hasNoTitle ? 1 : 0);
```

Run: `npx tsx scripts/_verify_a1.ts`
Expected: `PASS: no_title removed`

**Step 4: Typecheck**
`npx tsc --noEmit` — expect 0 errors.

**Step 5: Clean up**
`rm scripts/_verify_a1.ts`

**Step 6: Commit**
```bash
git add src/lib/ppt/types.ts
git commit -m "fix(ppt-data): restore titles on single_person DESIGNATION slides"
```

---

### Task A2: Switch Leadership Team / LT-2 / VH-Lead to multi_person

**Why:** `side_by_side` is legacy; user wants only `single_person` or `multi_person`. Leadership Team has 4–9 role-members (President, VP, ST, Mem Chair, etc.) → multi_person grid fits best.

**Files:**
- Modify: `ppt-service/meeting_config.py` (slide_11 at ~line 158, slide_13 at ~line 189, slide_14 at ~line 206)
- Modify: `src/lib/ppt-slides.ts` — the entries for these three slide IDs. Change `templateKey: "side_by_side"` → `"multi_person"`.

**Step 1: Update meeting_config for slide_11_leadership_team**

Current:
```python
{
    "id": "slide_11_leadership_team",
    "order": 11,
    "label": "Leadership Team",
    "section": "Leadership Team",
    "template": "side_by_side",
    "multi": True,
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Leadership Team"},
        {"key": "name", "label": "Name", "type": "text"},
        {"key": "subtitle", "label": "Role (e.g. President, Vice President)", "type": "text"},
        {"key": "photo", "label": "Photo", "type": "photo"},
        {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
    ],
},
```

Replace with:
```python
{
    "id": "slide_11_leadership_team",
    "order": 11,
    "label": "Leadership Team",
    "section": "Leadership Team",
    "template": "multi_person",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Leadership Team"},
        {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
        {"key": "people", "label": "Leadership Members", "type": "person_list", "count": 10,
         "person_fields": ["name", "role", "photo"]},
    ],
},
```

**Step 2: Same for slide_13_leadership_team_2 (retain recurring intent)**

Replace its dict analogously — `template: "multi_person"`, remove `multi: True`, drop `name/subtitle/photo`, add `people` list.

**Step 3: Same for slide_14_visitor_host_lead**

Replace its dict with `template: "multi_person"`, `people` field. Keep the italic title. Label "Visitor Host Team — Lead" or just "Visitor Host Team".

**Step 4: Update src/lib/ppt-slides.ts**

For each of these three slide IDs, change `templateKey: "side_by_side"` → `templateKey: "multi_person"`.

Use grep to find them:
```bash
grep -n 'slide_11_leadership_team\|slide_13_leadership_team_2\|slide_14_visitor_host_lead' src/lib/ppt-slides.ts
```

**Step 5: Verify buildSlideData multi_person still handles these**

Already confirmed — case "multi_person" in types.ts handles `title` (via roleName) + `people` list. No changes needed there.

**Step 6: Regenerate test PPT locally (optional sanity)**

After deploy (Part A Task A9), the Leadership Team slide should render all LT members as a grid on ONE slide instead of 9 separate side-by-side slides.

**Step 7: Commit**
```bash
git add ppt-service/meeting_config.py src/lib/ppt-slides.ts
git commit -m "fix(ppt-config): Leadership Team + VH-Lead use multi_person grid (retire side_by_side)"
```

---

### Task A3: Add slide_17b_notable_networker + slide_21c_one_plus to meeting_config

**Why:** Both exist in `src/lib/ppt-slides.ts` AND in DB `RoleSlideMapping`, but are missing from `ppt-service/meeting_config.py` — so Python silently ignores them and the slides don't render.

**File:** `ppt-service/meeting_config.py` — insert new entries in the right positions per their `order` keys.

**Step 1: Insert slide_17b_notable_networker (order=17.5) after slide_17_extended_lt**

Locate the slide_17_extended_lt block (around line 254). After its closing `},` add:

```python
    # 17b. Notable Networker (designation-driven, single or multi member)
    {
        "id": "slide_17b_notable_networker",
        "order": 17.5,
        "label": "Notable Networker",
        "section": "Extended LT",
        "template": "single_person",  # Node multi_person chunker handles 2+ members automatically
        "recurring_group": "notable_networker",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Notable Networker"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "subtitle", "label": "Role", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
```

**Step 2: Insert slide_21c_one_plus (order=21.7) after slide_21b_5_consecutive_months**

Note: slide_21b's order will move to 64.5 in Task A8 ordering. Insert 21c at 21.7 for now; reorder in A8.

Around the slide_21b block (line ~319), AFTER its closing `},`:

```python
    # 21c. One Plus (designation — to be consolidated with Notable Networker as "Achievements" in Part B)
    {
        "id": "slide_21c_one_plus",
        "order": 21.7,
        "label": "One Plus",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "One Plus"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
```

**Step 3: Verify meeting_config still loads**

```bash
python -c "import sys; sys.path.insert(0, r'd:/Projects/GoGreen/ppt-service'); from meeting_config import MEETING_SLIDES; print(len(MEETING_SLIDES))"
```
Expected: `103` (was 101, +2).

**Step 4: Commit**
```bash
git add ppt-service/meeting_config.py
git commit -m "fix(ppt-config): add slide_17b_notable_networker + slide_21c_one_plus (sync with Node catalog)"
```

---

### Task A4: Remove slide_34_education_slot (static Networking Education title)

**Why:** User confirmed prod slide 41 is a static "NETWORKING EDUCATION" title card that should be deleted; only the designation-linked slide_35 (which becomes prod slide 42) should remain.

**Files:**
- Modify: `ppt-service/meeting_config.py` — delete the slide_34_education_slot block entirely (around lines 503-514).
- Modify: `src/lib/ppt-slides.ts` — remove the matching entry (grep for `slide_34_education_slot`).

**Step 1: Grep to locate**

```bash
grep -n 'slide_34_education_slot' ppt-service/meeting_config.py src/lib/ppt-slides.ts
```

**Step 2: Remove both entries**

Delete the entire dict block in meeting_config.py AND the catalog entry in ppt-slides.ts.

**Step 3: Verify**

```bash
grep -n 'slide_34_education_slot' ppt-service/meeting_config.py src/lib/ppt-slides.ts
```
Expected: no matches.

```bash
python -c "from meeting_config import MEETING_SLIDES; print(len(MEETING_SLIDES))"
```
Expected: `102` (was 103 after A3, now 102).

**Step 4: Typecheck + lint**

```bash
npx tsc --noEmit    # must pass
```

**Step 5: Commit**
```bash
git add ppt-service/meeting_config.py src/lib/ppt-slides.ts
git commit -m "chore(ppt-config): remove redundant slide_34_education_slot (duplicate of slide_35 networking_education)"
```

---

### Task A5: Add "Please Keep Phones on Silent" slide (image-only)

**Why:** New slide; must come after Notable Networker (slide_17b, order=17.5). Image_slide with `full_slide: "true"` so the image fills the body without a separate title.

**Files:**
- Modify: `ppt-service/meeting_config.py` — insert after slide_17b_notable_networker block.
- Modify: `src/lib/ppt-slides.ts` — add matching catalog entry.

**Step 1: Insert into meeting_config**

After the slide_17b_notable_networker block (added in A3), insert:

```python
    # 17c. Please Keep Phones on Silent (static image card — user-uploaded)
    {
        "id": "slide_17c_phones_on_silent",
        "order": 17.6,
        "label": "Please Keep Phones on Silent",
        "section": "Extended LT",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "hidden", "default": ""},
            {"key": "full_slide", "label": "", "type": "hidden", "default": "true"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
```

**Step 2: Add to ppt-slides.ts catalog**

Find the existing Extended LT section entries and add:
```typescript
{ id: "slide_17c_phones_on_silent", label: "Please Keep Phones on Silent", type: "STATIC", section: "Extended LT", templateKey: "image_slide" },
```

(Use `STATIC` or whatever the non-designation non-data-driven type is — grep for `type: "STATIC"` in ppt-slides.ts first to confirm naming.)

**Step 3: Verify slide count**

```bash
python -c "from meeting_config import MEETING_SLIDES; print(len(MEETING_SLIDES))"
```
Expected: `103`.

**Step 4: Typecheck passes.**

**Step 5: Commit**
```bash
git commit -m "feat(ppt-config): add 'Please Keep Phones on Silent' image slide (order 17.6)"
```

---

### Task A6: Reorder slides per user spec

**Why:** Consolidate all ordering changes in one commit so the final deck has the right flow.

**File:** `ppt-service/meeting_config.py` only.

**Step 1: Apply these `order` changes**

| slide_id | old order | new order |
|---|---|---|
| slide_25_title_sponsor_2 | 25 | **8.5** |
| slide_39_gold_sponsor_2 | 39 | **35.5** |
| slide_40_gold_sponsor_video | 40 | **35.6** |
| slide_21b_5_consecutive_months | 21.5 | **64.5** |
| slide_37_champions | 37 | **44.5** |

For each: find the block, edit `"order": N` to the new value. Don't change any other field.

**Step 2: Verify ordering via sort check**

```bash
python -c "
import sys; sys.path.insert(0, r'd:/Projects/GoGreen/ppt-service')
from meeting_config import MEETING_SLIDES
# Print in order
for s in sorted(MEETING_SLIDES, key=lambda x: x['order']):
    print(f\"{s['order']:>6.2f}  {s['id']}\")
" | head -50
```

Confirm the moved slides appear at the right positions (title_sponsor_2 between chapter_partners and president_announcement_2, etc).

**Step 3: Commit**
```bash
git add ppt-service/meeting_config.py
git commit -m "chore(ppt-config): reorder slides per user spec (title sponsor 2 after chapter partners, etc.)"
```

---

### Task A7: Ensure slide_21c_one_plus + slide_17b_notable_networker don't have conflicting emissions from Node generators

**Why:** `rules-based.ts` may emit data to these slide keys that would override the designation-based membership. Scan the Node generators.

**Files (read-only scan + targeted fix):**
- `src/lib/ppt/generators/rules-based.ts`
- `src/lib/ppt/generators/data-driven.ts`

**Step 1: Grep for the two slide IDs**

```bash
grep -n 'slide_17b_notable_networker\|slide_21c_one_plus\|notableNetworker\|onePlus' src/lib/ppt/generators/
```

**Step 2: If any `slides["slide_21c_one_plus"] = {...}` or similar exists, delete that block.**

Designation data flow is authoritative; data-driven emissions would clobber it. This likely does NOT exist (those slides were never wired), but verify.

**Step 3: If nothing found, no-op.** Skip this task's commit.

**Step 4: If fix needed, commit:**
```bash
git commit -m "refactor(ppt-rules): drop data-driven emission for slide_17b/21c (now designation-driven)"
```

---

### Task A8: Add Achievements RoleDefinition seed (preparation for Part B)

**Why:** Before we can migrate roles, the seed file must include a new "Achievements" role so fresh chapter setups get it automatically.

**Files:**
- Grep for where RoleDefinition seed lives: `grep -rn 'Notable Networker' src/ prisma/ ppt-service/ scripts/ --include='*.ts' --include='*.mjs' --include='*.sql' --include='*.py' | head`
- Modify: whichever file is the seed source.

**Step 1: Find the seed source**

```bash
grep -rln "Notable Networker.*slide_17b\|'Notable Networker'" src/ prisma/ scripts/ 2>/dev/null | head
```

Likely candidates: `src/lib/seed-role-definitions.ts` or `scripts/seed-*.mjs`. If the DB was seeded imperatively (one-off SQL), this task may have no file to change — then defer fully to Part B.

**Step 2: If seed file exists, add Achievements entry**

Add a new RoleDefinition:
```
{
  name: "Achievements",
  displayOrder: <after existing Notable Networker's order>,
  maxPerSlide: 8,
  slideMappings: [{ slideId: "slide_17b_notable_networker", displayOrder: 0 }],  // reuse the slide; Notable Networker role goes away in Part B
}
```

Remove the old `Notable Networker` + `One Plus` role entries from the same seed.

**Step 3: If no seed file (DB is source of truth), skip this task.** Note in Part B Task B1.

**Step 4: Commit (if changes):**
```bash
git commit -m "feat(ppt-seed): add Achievements role (replaces Notable Networker + One Plus)"
```

---

### Task A9: Local + prod end-to-end verification for Part A

**Step 1: Push branch**
```bash
git push gitlab feat/data-driven-slides-fixes
```

**Step 2: Deploy to prod**
```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && git fetch gitlab && git reset --hard gitlab/feat/data-driven-slides-fixes && docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --build app ppt-service"
```

**Step 3: Confirm containers healthy**
```bash
ssh bni@192.168.2.25 "docker ps --format '{{.Names}} | {{.Status}}'"
```

**Step 4: Regenerate prod PPT + download**

```bash
ssh bni@192.168.2.25 'docker compose -f /home/bni/bni-tlr/docker-compose.yml -f /home/bni/bni-tlr/docker-compose.traefik.yml exec -T app node -e "const fs=require(\"fs\");fetch(\"http://app:3000/api/ppt/auto-generate\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:JSON.stringify({chapterId:\"612ceca3-d861-473f-981e-45e24f249c9b\"})}).then(r=>r.arrayBuffer()).then(b=>{fs.writeFileSync(\"/tmp/out.zip\",Buffer.from(b));console.log(\"wrote\",b.byteLength)})"'
ssh bni@192.168.2.25 "docker cp bni-tlr-app-32:/tmp/out.zip /tmp/prod-partA.zip && rm -rf /tmp/prod-partA && mkdir /tmp/prod-partA && cd /tmp/prod-partA && unzip -o -q /tmp/prod-partA.zip main.pptx && unzip -o -q main.pptx 'ppt/slides/*.xml' -d extracted && tar czf /tmp/prod-partA-slides.tar.gz -C extracted ppt/slides/"
scp bni@192.168.2.25:/tmp/prod-partA-slides.tar.gz /tmp/ && rm -rf /tmp/prod_partA && mkdir /tmp/prod_partA && tar xzf /tmp/prod-partA-slides.tar.gz -C /tmp/prod_partA
```

**Step 5: Run regression script**

Write `d:/tmp/verify_part_a.py` that checks:
- [ ] First occurrence of "President Announcement" text renders as TITLE (top of slide, not subtitle)
- [ ] "Title Sponsor" renders as title on slide 5 / 8.5 equivalent
- [ ] "Networking Education" title renders on speaker slide
- [ ] Static NETWORKING EDUCATION title-only slide is GONE
- [ ] Leadership Team renders as ONE slide with multiple photos (not 9 separate slides)
- [ ] Notable Networker slide exists (title + subtitle + name)
- [ ] Please Keep Phones on Silent slide exists in position 17.6 order
- [ ] Title Sponsor 2 appears right after Chapter Partners in the generated deck
- [ ] Gold Sponsor 2 appears after Networking Education
- [ ] 5 Consecutive Months appears after 10th President Announcement

All assertions must pass. Paste output to user.

**Step 6: If verification passes, Part A complete.** If any fail, file fix tasks.

---

## Part B — Designation consolidation: "Achievements" role (Tasks B1–B3)

### Task B1: One-off SQL to create Achievements role + delete old roles

**Files:**
- Create: `scripts/one-off/2026-04-20-achievements-role.sql`

**Step 1: Pre-migration DB inspection**

Confirm current state:
```bash
ssh bni@192.168.2.25 "docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c \"SELECT rd.id, rd.name, rd.\\\"maxPerSlide\\\", COUNT(rsm.id) AS mappings, COUNT(cd.id) AS assignments FROM \\\"RoleDefinition\\\" rd LEFT JOIN \\\"RoleSlideMapping\\\" rsm ON rsm.\\\"roleDefinitionId\\\"=rd.id LEFT JOIN \\\"ChapterDesignation\\\" cd ON cd.\\\"roleDefinitionId\\\"=rd.id WHERE rd.name IN ('Notable Networker', 'One Plus') GROUP BY rd.id, rd.name, rd.\\\"maxPerSlide\\\";\""
```

Record the role IDs and any existing designation assignments (member→role links) — the migration needs to move those to Achievements.

**Step 2: Author the migration SQL**

Create `scripts/one-off/2026-04-20-achievements-role.sql`:

```sql
-- Migration: consolidate "Notable Networker" + "One Plus" into "Achievements".
-- Apply manually after review: change final ROLLBACK to COMMIT and re-run.
BEGIN;

-- Scope: Kronos chapter only (id hard-coded; adjust for other chapters if needed).
\set chapter_id '612ceca3-d861-473f-981e-45e24f249c9b'

-- 1. Verify before
\echo '--- BEFORE ---'
SELECT name, id FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus', 'Achievements');
SELECT rd.name, COUNT(cd.id) AS assigned FROM "ChapterDesignation" cd JOIN "RoleDefinition" rd ON rd.id = cd."roleDefinitionId" WHERE rd."chapterId" = :'chapter_id' AND rd.name IN ('Notable Networker', 'One Plus') GROUP BY rd.name;

-- 2. Insert new Achievements role (uses a generated uuid7-ish id)
INSERT INTO "RoleDefinition" (id, "chapterId", name, "displayOrder", "maxPerSlide", "displayMode", "createdAt", "updatedAt")
VALUES (
    gen_random_uuid()::text,
    :'chapter_id',
    'Achievements',
    -- displayOrder: place right after the old Notable Networker's slot
    COALESCE((SELECT "displayOrder" FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name = 'Notable Networker'),
             (SELECT MAX("displayOrder") FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id') + 1),
    8,  -- matches Notable Networker's maxPerSlide
    'ROLE_TITLE'::"SlideDisplayMode",
    NOW(), NOW()
)
ON CONFLICT DO NOTHING;

-- 3. Move all designation assignments from old roles to Achievements.
-- New role id lookup:
WITH new_role AS (
    SELECT id FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name = 'Achievements'
),
old_roles AS (
    SELECT id FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus')
)
UPDATE "ChapterDesignation"
SET "roleDefinitionId" = (SELECT id FROM new_role)
WHERE "roleDefinitionId" IN (SELECT id FROM old_roles);

-- 4. Re-point RoleSlideMapping: give Achievements both slide_17b_notable_networker and slide_21c_one_plus.
-- Re-point the existing mappings (they have UNIQUE slideId).
WITH new_role AS (
    SELECT id FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name = 'Achievements'
),
old_roles AS (
    SELECT id FROM "RoleDefinition" WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus')
)
UPDATE "RoleSlideMapping"
SET "roleDefinitionId" = (SELECT id FROM new_role)
WHERE "roleDefinitionId" IN (SELECT id FROM old_roles);

-- 5. Delete the empty old roles
DELETE FROM "RoleDefinition"
WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus')
  AND id NOT IN (SELECT "roleDefinitionId" FROM "RoleSlideMapping")
  AND id NOT IN (SELECT "roleDefinitionId" FROM "ChapterDesignation");

-- 6. Verify after
\echo '--- AFTER ---'
SELECT rd.name, rd.id, rd."maxPerSlide", COUNT(rsm.id) AS mappings, COUNT(cd.id) AS assignments FROM "RoleDefinition" rd LEFT JOIN "RoleSlideMapping" rsm ON rsm."roleDefinitionId"=rd.id LEFT JOIN "ChapterDesignation" cd ON cd."roleDefinitionId"=rd.id WHERE rd."chapterId" = :'chapter_id' AND rd.name IN ('Notable Networker', 'One Plus', 'Achievements') GROUP BY rd.name, rd.id, rd."maxPerSlide";

ROLLBACK;  -- ← DRY RUN. Flip to COMMIT after review.
```

**Step 3: Dry-run on prod**

```bash
scp scripts/one-off/2026-04-20-achievements-role.sql bni@192.168.2.25:/tmp/
ssh bni@192.168.2.25 "docker cp /tmp/2026-04-20-achievements-role.sql bni-tlr-db-1:/tmp/m.sql && docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -f /tmp/m.sql"
```

Review the BEFORE/AFTER output. Expected AFTER: 1 "Achievements" row with mappings=2 and assignments=(total from both old roles).

**Step 4: Commit the SQL file (dry-run version)**

```bash
git add scripts/one-off/2026-04-20-achievements-role.sql
git commit -m "chore(db): one-off SQL to consolidate Notable Networker + One Plus into Achievements (dry-run)"
```

---

### Task B2: Apply the migration on prod (user confirms first)

**Step 1: Flip ROLLBACK → COMMIT**

Edit the SQL file on prod OR locally and re-copy:
```bash
ssh bni@192.168.2.25 "sed -i 's/^ROLLBACK;  -- .*/COMMIT;/' /tmp/2026-04-20-achievements-role.sql"
```

**Step 2: Apply**
```bash
ssh bni@192.168.2.25 "docker cp /tmp/2026-04-20-achievements-role.sql bni-tlr-db-1:/tmp/m.sql && docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -f /tmp/m.sql"
```

Expected: `COMMIT` at the end. AFTER section shows only `Achievements` with the consolidated assignments.

**Step 3: Regenerate prod PPT and verify**

Same regen dance as A9. Confirm:
- Notable Networker slide renders with the correct assigned member(s)
- One Plus slide renders with the correct assigned member(s) — should be the SAME people as Notable Networker now (both backed by the same Achievements role)
- No duplicates, no missing

---

### Task B3: UI-level role rename verification (read-only spot-check)

**Step 1: Open Designations page in browser**

Navigate to `https://kronos.letsdoitsmartly.com/designations` (or whatever the prod URL is).

**Step 2: Confirm**

- "Achievements" role is visible
- Old "Notable Networker" + "One Plus" roles are gone
- Assigned members under Achievements are correct

If any UI rough edges exist (e.g. role form still lists old names), file a follow-up — this task is pass/fail observation only.

---

## Part C — Slide Manager UX: cross-section drag + clone (Tasks C1–C5)

### Task C1: UX brief via ui-ux-pro-max + frontend-design

**The implementer MUST invoke these skills BEFORE writing code.**

**Ask ui-ux-pro-max:**
> "We have a React admin panel for managing PowerPoint slides, grouped by section (e.g. 'Leadership Team', 'VP Report', 'Weekly Stats'). Sections are headers in a vertical list; within each section, slides are draggable via @dnd-kit. We want to extend this so a slide can be dragged from one section to another (dropping into a different section changes the slide's `section` field and its position). Also want a 'Clone' button per slide that instantly creates a duplicate. UX patterns for: (a) cross-section drop target styling (should sections look receptive while dragging?), (b) clone button placement — icon in the row, a kebab menu, or elsewhere? (c) clone should keep the clone adjacent to the original — should it get a modified label like '… (copy)'?"

**Ask frontend-design:**
> "What's the most robust @dnd-kit setup for cross-section drag-drop when items are grouped by a field and sections are visual collapsible groups? Options: one top-level SortableContext spanning all items + dynamically compute section change on drop vs. multiple SortableContext (one per section) with a shared DndContext. Which is more resilient to edge cases like empty sections becoming drop targets, keyboard navigation, and sticky scrolling?"

**Write up the answers** in a short design doc at `docs/plans/2026-04-20-slide-manager-ux-notes.md` (1 page) and commit it. This informs Tasks C2-C5.

---

### Task C2: Extend slide update API to accept `section` changes + add clone endpoint

**Files:**
- Existing (read-only): `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts` — the `PUT` already accepts `section` (confirmed via the hook on line 60 of `src/hooks/useSlideDefinitions.ts`).
- Create: `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts` — new POST endpoint.

**Step 1: Write the clone endpoint**

```typescript
// POST /api/chapters/:chapterId/slide-definitions/:slideId/clone
// Creates a duplicate SlideDefinition with a new ID, label " (Copy)" suffix,
// same section, and displayOrder immediately after the source.
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ chapterId: string; slideId: string }> }
) {
  const { chapterId, slideId } = await params;
  const src = await prisma.slideDefinition.findUnique({
    where: { id: slideId, chapterId },
  });
  if (!src) return NextResponse.json({ error: "Slide not found" }, { status: 404 });

  // Shift all later slides down by 1
  await prisma.slideDefinition.updateMany({
    where: { chapterId, displayOrder: { gt: src.displayOrder } },
    data: { displayOrder: { increment: 1 } },
  });

  const clone = await prisma.slideDefinition.create({
    data: {
      chapterId,
      slideKey: `${src.slideKey}__clone_${Date.now()}`, // must be unique
      label: `${src.label} (Copy)`,
      slideType: src.slideType,
      section: src.section,
      templateKey: src.templateKey,
      isEnabled: src.isEnabled,
      displayOrder: src.displayOrder + 1,
      config: src.config ?? {},
    },
  });

  return NextResponse.json({ slide: clone });
}
```

**Step 2: Write a test (Node test-client style or Playwright integration)**

```bash
grep -rn '@testing-library\|playwright\|jest' package.json  # find test runner
```

If there's Playwright, add:
```typescript
// tests/slide-manager-clone.spec.ts
// Minimally: hit the endpoint, assert new slide created with "(Copy)" label.
```

Otherwise, write a quick `scripts/_verify_c2.ts` that hits the endpoint via fetch and asserts 201 response + clone shape.

**Step 3: Typecheck + lint**

`npx tsc --noEmit && npx eslint src/app/api/chapters/.../clone/route.ts`

**Step 4: Commit**
```bash
git add src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts
git commit -m "feat(slide-manager-api): POST /slide-definitions/:id/clone endpoint"
```

---

### Task C3: Hook for cloning slides

**File:** `src/hooks/useSlideDefinitions.ts`

**Step 1: Add `useCloneSlide` hook** (matches the existing pattern for `useCreateSlide`):

```typescript
export function useCloneSlide(chapterId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (slideId: string) => {
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}/clone`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to clone slide");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
    },
  });
}
```

**Step 2: Commit**
```bash
git commit -m "feat(slide-manager-hooks): useCloneSlide hook"
```

---

### Task C4: Slide manager UI — cross-section drag-drop

**File:** `src/app/(dashboard)/slide-manager/page.tsx`

**Step 1: Restructure SortableContext**

Currently: each `SectionGroup` wraps its own `SortableContext` (line 256). This limits drag to within a section.

Change to: one top-level `SortableContext` spanning ALL slides; `SectionGroup` becomes a visual wrapper that maintains the section header but doesn't create its own context. Use per-section visual droppable zones instead.

Reference approach (pseudo-code):

```typescript
<DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
  <SortableContext items={localSlides.map(s => s.id)} strategy={verticalListSortingStrategy}>
    {groupedSlides.map(group => (
      <SectionGroup key={group.section} section={group.section} slides={group.slides} ...>
        {/* SortableItem children rendered directly inside the flat context */}
      </SectionGroup>
    ))}
  </SortableContext>
</DndContext>
```

**Step 2: Update `handleDragEnd` to detect cross-section drops**

```typescript
const handleDragEnd = (event: DragEndEvent) => {
  const { active, over } = event;
  if (!over || active.id === over.id || !localSlides) return;

  const oldIndex = localSlides.findIndex((s) => s.id === active.id);
  const newIndex = localSlides.findIndex((s) => s.id === over.id);
  if (oldIndex === -1 || newIndex === -1) return;

  // Detect if destination slide is in a different section
  const srcSlide = localSlides[oldIndex];
  const dstSlide = localSlides[newIndex];
  const crossingSection = srcSlide.section !== dstSlide.section;

  const updated = [...localSlides];
  const [moved] = updated.splice(oldIndex, 1);
  // When crossing sections, adopt the destination section
  if (crossingSection) {
    moved.section = dstSlide.section;
  }
  updated.splice(newIndex, 0, moved);

  const reordered = updated.map((s, i) => ({ ...s, displayOrder: i + 1 }));
  setLocalSlides(reordered);
  setHasUnsavedChanges(true);
};
```

**Step 3: Update `handleSave` to persist section changes**

```typescript
const handleSave = async () => {
  if (!localSlides) return;
  await reorderSlides.mutateAsync(localSlides.map((s) => s.id));
  const original = data?.data ?? [];
  const originalMap = new Map(original.map((s) => [s.id, s]));
  const updates = localSlides
    .filter((s) => {
      const orig = originalMap.get(s.id);
      return orig && (orig.isEnabled !== s.isEnabled || orig.section !== s.section);
    })
    .map((s) => updateSlide.mutateAsync({
      slideId: s.id,
      isEnabled: s.isEnabled,
      section: s.section,
    }));
  await Promise.all(updates);
  setHasUnsavedChanges(false);
};
```

**Step 4: Manual testing flow**

1. Start local dev server: `npm run dev`
2. Open slide manager at `http://localhost:3000/slide-manager`
3. Drag a slide from "Leadership Team" section into "VP Report" section.
4. Confirm it visually moves into the new section and the unsaved-changes banner appears.
5. Click Save → confirm section persists via page reload.

**Step 5: Commit**
```bash
git commit -m "feat(slide-manager-ui): cross-section drag-drop updates section + order"
```

---

### Task C5: Slide manager UI — Clone button per slide

**File:** `src/app/(dashboard)/slide-manager/page.tsx`

**Step 1: Add Clone button + handler**

In the slide row component (inside SortableItem or SectionGroup), add a clone button (icon button, right of the drag handle).

```typescript
const cloneSlide = useCloneSlide(selectedChapterId);

// In the row:
<Button size="sm" variant="ghost" onClick={() => cloneSlide.mutate(slide.id)} disabled={cloneSlide.isPending}>
  <CopyIcon className="h-4 w-4" />
</Button>
```

Import `CopyIcon` from `lucide-react` (check `package.json` for the icon lib first).

**Step 2: After clone succeeds, the query invalidates and the new slide appears right after the source. Visually confirm.**

**Step 3: Commit**
```bash
git commit -m "feat(slide-manager-ui): clone button duplicates slide in-place"
```

---

## Final verification (cross-part end-to-end)

### Task FINAL: Deploy everything + sanity check

**Step 1: Push everything**
```bash
git push gitlab feat/data-driven-slides-fixes
```

**Step 2: Deploy app + ppt-service**
```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && git fetch gitlab && git reset --hard gitlab/feat/data-driven-slides-fixes && docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --build app ppt-service"
```

**Step 3: Verify containers healthy**
```bash
ssh bni@192.168.2.25 "docker ps --format '{{.Names}} | {{.Status}}'"
```

**Step 4: Regenerate prod PPT + download**

Same dance as A9.

**Step 5: Run a consolidated regression script** `d:/tmp/verify_all.py` that checks every item from the user's list:

- [A1] President Announcement title renders (4+ slides)
- [A1] Title Sponsor title renders
- [A1] Networking Education title renders + it's a person slide (photo + name)
- [A2] Leadership Team renders as a multi_person grid (1 slide, 4+ photos)
- [A3] Notable Networker slide present
- [A3] One Plus slide present
- [A4] No static "NETWORKING EDUCATION" title-only slide
- [A5] "Please Keep Phones on Silent" slide position
- [A6] Title Sponsor 2 immediately after Chapter Partners
- [A6] 5 Consecutive Months immediately after 10th President Announcement
- [A6] Gold Sponsor 2 immediately after Networking Education
- [A6] Champions immediately after BNI Code of Ethics
- [B] Notable Networker + One Plus slides share the SAME members (both from Achievements role)

**Step 6: Visual spot-check** by opening the regenerated .pptx in PowerPoint and flipping through.

**Step 7: Test slide manager in browser**

1. Navigate to prod slide-manager page.
2. Drag a slide across sections — confirm section label changes + save works.
3. Clone a slide — confirm "(Copy)" appears immediately below the source.

**Step 8: Report final status to user.**

---

## Summary of touched files

| File | Tasks |
|------|-------|
| `src/lib/ppt/types.ts` | A1 |
| `ppt-service/meeting_config.py` | A2, A3, A4, A5, A6 |
| `src/lib/ppt-slides.ts` | A2, A4, A5 |
| `src/lib/ppt/generators/rules-based.ts` (maybe) | A7 |
| `scripts/one-off/2026-04-20-achievements-role.sql` | B1 |
| `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts` | C2 |
| `src/hooks/useSlideDefinitions.ts` | C3 |
| `src/app/(dashboard)/slide-manager/page.tsx` | C4, C5 |
| `docs/plans/2026-04-20-slide-manager-ux-notes.md` | C1 |

~15 focused commits. Deployment is a single app + ppt-service rebuild at the end (Task FINAL).

---

## Execution

Using superpowers:subagent-driven-development:

- Implementer subagent per task, with TDD + verification-before-completion.
- Spec reviewer + code quality reviewer after each.
- For Task C1 (UX brief): implementer invokes ui-ux-pro-max + frontend-design first.

Start with Task A1.
