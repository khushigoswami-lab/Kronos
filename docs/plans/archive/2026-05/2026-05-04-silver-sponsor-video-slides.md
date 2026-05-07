# Silver Sponsor A–F Video Slides Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Give each Silver Sponsor A–F slot its own dedicated video slide (VP uploads directly in `/slide-manager`), matching the Title Sponsor / Gold Sponsor pattern, and remove the current `sponsor_video_sequence` linkage to member profile videos.

**Architecture:** Two-part change. (1) DB migration: update `RoleSlideMapping.templateKey` for the 6 A–F roles from `sponsor_video_sequence` → `presenter_card`, then insert 6 new STATIC `SlideDefinition` rows (type `video`) placed immediately after each name-card slide. (2) Python `meeting_config.py`: change the A–F slide `template` field from `sponsor_video_sequence` → `presenter_card`, update their `fields` list to match the presenter_card contract, and add 6 new `video`-template entries.

**Tech Stack:** Prisma/PostgreSQL raw SQL migration, Python meeting_config.py, no Next.js changes needed.

---

## Context

### Current prod DB state (queried 2026-05-04)

| slideKey | section | displayOrder |
|---|---|---|
| slide_07c_silver_sponsor_c | Speaker Rotation | 84 |
| slide_07d_silver_sponsor_d | Speaker Rotation | 85 |
| slide_07e_silver_sponsor_e | Reports & Closing | 97 |
| slide_07f_silver_sponsor_f | Reports & Closing | 98 |
| slide_07a_silver_sponsor_a | Weekly Presentation | 132 |
| slide_07b_silver_sponsor_b | Weekly Presentation | 134 |

ChapterId (Kronos): `612ceca3-d861-473f-981e-45e24f249c9b`

### RoleSlideMapping state
Each of silver-sponsor-a through silver-sponsor-f has exactly one `RoleSlideMapping` pointing at its matching SlideDefinition, with `templateKey = 'sponsor_video_sequence'`.

### Title Sponsor pattern (what to replicate)
- `slide_05_title_sponsor`: DESIGNATION, `single_person` template
- `slide_05b_title_sponsor_video`: STATIC, `video` template, one field `video_path`

---

## Task 1: DB migration — update RoleSlideMapping templateKey + insert video SlideDefinitions

**Files:**
- Create: `prisma/migrations/20260504_silver_sponsor_video_slides/migration.sql`

This task has two parts: update the 6 RoleSlideMappings, then insert 6 new SlideDefinition rows with the video slides placed immediately after each name-card.

### Step 1: Create the migration directory and file

```bash
mkdir -p prisma/migrations/20260504_silver_sponsor_video_slides
```

### Step 2: Write the migration SQL

Create `prisma/migrations/20260504_silver_sponsor_video_slides/migration.sql` with the content below.

**Key SQL design notes:**
- Each video slide is inserted at `name_card_displayOrder + 1` by first shifting all slides with `displayOrder > name_card_displayOrder` up by 1.
- Process in **descending displayOrder order** (07b → 07a → 07f → 07e → 07d → 07c) so each shift only affects slides above the current one, not the name cards we haven't processed yet.
- `ord_*` variables capture original values at the start of the DO block before any mutations — this is intentional; see the inline comments.
- The `section` for each video slide is copied from its name card so it lands in the same section bucket.

```sql
-- Part 1: Change RoleSlideMapping.templateKey from sponsor_video_sequence → presenter_card
-- for the 6 Silver Sponsor A–F designation mappings.
UPDATE "RoleSlideMapping" rsm
SET "templateKey" = 'presenter_card'
FROM "RoleDefinition" rd
WHERE rsm."roleId" = rd.id
  AND rd.slug IN (
    'silver-sponsor-a', 'silver-sponsor-b', 'silver-sponsor-c',
    'silver-sponsor-d', 'silver-sponsor-e', 'silver-sponsor-f'
  )
  AND rsm."templateKey" = 'sponsor_video_sequence';

-- Part 2: Insert 6 new STATIC video SlideDefinitions, one per A–F slot,
-- placed immediately after each name-card slide.
DO $$
DECLARE
  cid  TEXT := '612ceca3-d861-473f-981e-45e24f249c9b';
  ord_07b INTEGER;
  ord_07a INTEGER;
  ord_07f INTEGER;
  ord_07e INTEGER;
  ord_07d INTEGER;
  ord_07c INTEGER;
  sec_07a TEXT;
  sec_07b TEXT;
  sec_07c TEXT;
  sec_07d TEXT;
  sec_07e TEXT;
  sec_07f TEXT;
BEGIN
  -- Capture original displayOrder and section values before any mutations.
  SELECT "displayOrder", section INTO ord_07a, sec_07a FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07a_silver_sponsor_a' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07b, sec_07b FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07b_silver_sponsor_b' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07c, sec_07c FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07c_silver_sponsor_c' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07d, sec_07d FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07d_silver_sponsor_d' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07e, sec_07e FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07e_silver_sponsor_e' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07f, sec_07f FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07f_silver_sponsor_f' AND "chapterId" = cid;

  -- ── 07b (highest) ────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07b;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07b_silver_sponsor_b_video', 'Silver Sponsor B Video',
     'STATIC', sec_07b, 'video', ord_07b + 1, false, false, 1, cid, NOW(), NOW());

  -- ── 07a ──────────────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07a;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07a_silver_sponsor_a_video', 'Silver Sponsor A Video',
     'STATIC', sec_07a, 'video', ord_07a + 1, false, false, 1, cid, NOW(), NOW());

  -- ── 07f ──────────────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07f;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07f_silver_sponsor_f_video', 'Silver Sponsor F Video',
     'STATIC', sec_07f, 'video', ord_07f + 1, false, false, 1, cid, NOW(), NOW());

  -- ── 07e ──────────────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07e;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07e_silver_sponsor_e_video', 'Silver Sponsor E Video',
     'STATIC', sec_07e, 'video', ord_07e + 1, false, false, 1, cid, NOW(), NOW());

  -- ── 07d ──────────────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07d;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07d_silver_sponsor_d_video', 'Silver Sponsor D Video',
     'STATIC', sec_07d, 'video', ord_07d + 1, false, false, 1, cid, NOW(), NOW());

  -- ── 07c (lowest) ─────────────────────────────────────────────
  UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
    WHERE "chapterId" = cid AND "displayOrder" > ord_07c;
  INSERT INTO "SlideDefinition"
    (id, "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", "maxPerSlide", "chapterId", "createdAt", "updatedAt")
  VALUES
    (gen_random_uuid(), 'slide_07c_silver_sponsor_c_video', 'Silver Sponsor C Video',
     'STATIC', sec_07c, 'video', ord_07c + 1, false, false, 1, cid, NOW(), NOW());

END $$;
```

### Step 3: Verify the migration SQL parses correctly (dry run)

SSH to prod VM and run against a local psql dry run:

```bash
ssh bni@192.168.2.25
docker exec bni-tlr-db-1 psql -U postgres -d bni_db -c "BEGIN; $(cat /tmp/migration.sql); ROLLBACK;" 2>&1 | grep -E "ERROR|NOTICE|UPDATE|INSERT"
```

Expected: 1 UPDATE (RoleSlideMapping), 6 INSERTs (SlideDefinitions), 6 UPDATEs (displayOrder shifts), no ERROR.

### Step 4: Apply the migration to prod

Copy the file to prod and apply:

```bash
scp prisma/migrations/20260504_silver_sponsor_video_slides/migration.sql bni@192.168.2.25:/tmp/
ssh bni@192.168.2.25 "docker exec -i bni-tlr-db-1 psql -U postgres -d bni_db < /tmp/migration.sql"
```

Expected output: `UPDATE 6`, followed by the PL/pgSQL block completing without errors.

### Step 5: Verify in prod DB

```bash
ssh bni@192.168.2.25 docker exec bni-tlr-app-138 node -e "
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function main() {
  const slides = await p.slideDefinition.findMany({
    where: { slideKey: { contains: 'silver_sponsor' } },
    select: { slideKey: true, slideType: true, templateKey: true, displayOrder: true, isEnabled: true },
    orderBy: { displayOrder: 'asc' }
  });
  console.log(JSON.stringify(slides, null, 2));
  const mappings = await p.roleSlideMapping.findMany({
    where: { role: { slug: { startsWith: 'silver-sponsor-' } } },
    select: { slideId: true, templateKey: true }
  });
  console.log(JSON.stringify(mappings, null, 2));
}
main();
"
```

Expected: 6 new `slide_07X_silver_sponsor_X_video` rows with `slideType: STATIC`, `templateKey: video`, `isEnabled: false`, each at `displayOrder = name_card_order + 1`. All 6 RoleSlideMappings show `templateKey: presenter_card`.

### Step 6: Commit

```bash
git add prisma/migrations/20260504_silver_sponsor_video_slides/migration.sql
git commit -m "feat(db): add Silver Sponsor A-F video slides + update RoleSlideMapping to presenter_card"
```

---

## Task 2: Python — update meeting_config.py

**Files:**
- Modify: `ppt-service/meeting_config.py`

### Step 1: Change slide_07a–07f template and fields

Find each `slide_07[a-f]_silver_sponsor_[a-f]` entry (there are 6).

For each, change:
- `"template": "sponsor_video_sequence"` → `"template": "presenter_card"`
- Replace the `fields` list. The old list had `sponsor_videos` and `people`. New list should match presenter_card's expected keys:

```python
"fields": [
    {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor A"},  # adjust A/B/.../F
    {"key": "name", "label": "Name", "type": "text"},
    {"key": "photo", "label": "Photo", "type": "photo"},
    {"key": "company", "label": "Company", "type": "text"},
    {"key": "category", "label": "Category", "type": "text"},
],
```

### Step 2: Add 6 new video slide entries after each name card

After each `slide_07X_silver_sponsor_X` block, add the matching video slide. Use the same `order` value + 0.05. Example for A (order 7.1):

```python
    # 7a video. Silver Sponsor A Video (static; VP uploads directly)
    {
        "id": "slide_07a_silver_sponsor_a_video",
        "order": 7.15,
        "label": "Silver Sponsor A Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
```

Repeat for B (7.25), C (7.35), D (7.45), E (7.55), F (7.65).

### Step 3: Verify Python syntax

```bash
python -m compileall ppt-service/meeting_config.py
```

Expected: `Compiling 'ppt-service/meeting_config.py'...` — no errors.

### Step 4: Commit

```bash
git add ppt-service/meeting_config.py
git commit -m "feat(ppt): add Silver Sponsor A-F video slides to meeting_config, switch name cards to presenter_card"
```

---

## Task 3: End-to-end verification

### Step 1: Run pre-commit gate

```bash
npm run lint && npx tsc --noEmit && python -m compileall ppt-service/
```

All must be clean.

### Step 2: Generate PPT via API and confirm no errors

From the prod VM (after deploy), run:

```bash
ssh bni@192.168.2.25 "curl -s -X POST http://<ppt_service_ip>:5051/generate-full \
  -H 'Content-Type: application/json' \
  --data-binary @/tmp/meeting_data.json"
```

Expected: `{"filename": "...", "slides_count": N, "url": "..."}` — no `error` key.

### Step 3: Check no sponsor_video_sequence data flows to build_sponsor_unit for 07a–07f

Verify by querying the RoleSlideMappings one more time (same as Task 1 Step 5). All 6 should show `presenter_card`.

### Step 4: Confirm the 6 video slides are visible in /slide-manager

Open `https://kronos.letsdoitsmartly.com/slide-manager` in browser. Confirm "Silver Sponsor A Video" through "Silver Sponsor F Video" appear in the slide list (disabled by default). The VP can enable them and upload via the video upload field.

---

## What this does NOT change

- `templates_sponsors.py` and `build_sponsor_unit` — unchanged; the `__unit is None` guard added in !146 still protects `slide_49b` which retains `sponsor_video_sequence`
- `designation-core.mjs` — no change to emitSponsorSequence; it just won't be called for A–F anymore since templateKey is now `presenter_card` (a SINGLE_MEMBER_TEMPLATES entry)
- Member profile `productServiceVideo` field — untouched; that's for a different purpose
- Gold / Title Sponsor slides — untouched
- `slide_49` and `slide_49b` (old Silver Sponsor 2/3) — untouched
