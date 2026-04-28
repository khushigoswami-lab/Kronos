-- ============================================================
-- Migration: Silver Sponsor video-sequence split (C13)
--
-- Replaces the legacy plural "Silver Sponsors" role with three
-- numbered roles, one per slot position:
--   - Silver Sponsor 1 → slide_07_silver_sponsors
--   - Silver Sponsor 2 → slide_49_silver_sponsor_announce
--   - Silver Sponsor 3 → slide_49b_silver_sponsor_video
--
-- Each new role renders 2 sponsors via the sponsor_video_sequence
-- template (two-per-slide invariant: maxPerSlide=2).
--
-- Existing ChapterDesignation rows on the legacy plural role are
-- migrated by ascending `order`: first 2 → Silver Sponsor 1,
-- next 2 → Silver Sponsor 2, last 2 → Silver Sponsor 3. `order`
-- resets to (1, 2) within each new role.
--
-- Idempotent: every INSERT uses ON CONFLICT DO NOTHING and every
-- UPDATE has a guard predicate. Safe to re-run.
-- ============================================================

-- ─── 1. SlideDefinition labels: rename to numbered slots ─────
UPDATE "SlideDefinition"
SET "label" = 'Silver Sponsor 1', "updatedAt" = NOW()
WHERE "slideKey" = 'slide_07_silver_sponsors'
  AND "label" <> 'Silver Sponsor 1';

UPDATE "SlideDefinition"
SET "label" = 'Silver Sponsor 2', "updatedAt" = NOW()
WHERE "slideKey" = 'slide_49_silver_sponsor_announce'
  AND "label" <> 'Silver Sponsor 2';

-- ─── 2. slide_49b: DATA_DRIVEN → DESIGNATION ─────────────────
-- Drop the legacy `video` template; DESIGNATION slides take their
-- template from RoleSlideMapping.templateKey instead. Reset
-- config to {} since the old `video_path` field is now invalid.
UPDATE "SlideDefinition"
SET "slideType"    = 'DESIGNATION'::"SlideType",
    "label"        = 'Silver Sponsor 3',
    "templateKey"  = '',
    "config"       = '{}'::jsonb,
    "updatedAt"    = NOW()
WHERE "slideKey" = 'slide_49b_silver_sponsor_video'
  AND ("slideType" <> 'DESIGNATION'
       OR "label" <> 'Silver Sponsor 3'
       OR "templateKey" <> ''
       OR "config"::text <> '{}');

-- ─── 3. Insert the three new RoleDefinition rows ─────────────
-- Idempotent via @@unique([chapterId, slug]).
-- TENURE / ROLE_TITLE / maxPerSlide=2 / allowMultiple=true.
INSERT INTO "RoleDefinition" (
  "id", "chapterId", "name", "slug", "allowMultiple", "frequency",
  "displayOrder", "isActive", "maxPerSlide", "displayMode",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  role_data.name,
  role_data.slug,
  true,                                   -- allowMultiple
  'TENURE'::"RoleFrequency",
  COALESCE(
    (SELECT MAX("displayOrder") FROM "RoleDefinition" WHERE "chapterId" = c.id),
    0
  ) + role_data.order_offset,
  true,                                   -- isActive
  2,                                      -- maxPerSlide (two per slot)
  'ROLE_TITLE'::"SlideDisplayMode",
  NOW(),
  NOW()
FROM "Chapter" c
CROSS JOIN (VALUES
  ('Silver Sponsor 1', 'silver-sponsor-1', 1),
  ('Silver Sponsor 2', 'silver-sponsor-2', 2),
  ('Silver Sponsor 3', 'silver-sponsor-3', 3)
) AS role_data(name, slug, order_offset)
ON CONFLICT ("chapterId", "slug") DO NOTHING;

-- ─── 4. Drop existing RoleSlideMappings for the 3 silver slides ──
-- The legacy "Silver Sponsors" role had a single mapping (typically
-- to slide_07) using the multi_person template. We need to remove
-- ANY existing mappings on these three slide ids before linking the
-- new roles, otherwise the @unique(slideId) on RoleSlideMapping
-- blocks the inserts below.
DELETE FROM "RoleSlideMapping"
WHERE "slideId" IN (
  'slide_07_silver_sponsors',
  'slide_49_silver_sponsor_announce',
  'slide_49b_silver_sponsor_video'
);

-- ─── 5. Link new roles to slides via RoleSlideMapping ────────
INSERT INTO "RoleSlideMapping" (
  "id", "roleDefinitionId", "slideId", "displayOrder",
  "displayMode", "templateKey", "createdAt"
)
SELECT
  gen_random_uuid(),
  rd.id,
  mapping_data.slide_id,
  1,
  'ROLE_TITLE'::"SlideDisplayMode",
  'sponsor_video_sequence',
  NOW()
FROM "RoleDefinition" rd
JOIN (VALUES
  ('silver-sponsor-1', 'slide_07_silver_sponsors'),
  ('silver-sponsor-2', 'slide_49_silver_sponsor_announce'),
  ('silver-sponsor-3', 'slide_49b_silver_sponsor_video')
) AS mapping_data(slug, slide_id) ON mapping_data.slug = rd."slug"
ON CONFLICT ("slideId") DO NOTHING;

-- ─── 6. Migrate ChapterDesignation rows from legacy role ─────
-- Per chapter, partition the rows on the legacy plural role by
-- ascending `order` and split into 3 groups of 2:
--   order rank 1-2 → Silver Sponsor 1, with new order 1, 2
--   order rank 3-4 → Silver Sponsor 2, with new order 1, 2
--   order rank 5-6 → Silver Sponsor 3, with new order 1, 2
-- Designations beyond rank 6 are NOT migrated (they shouldn't
-- exist; the legacy role had 6 designations per spec). If any
-- exist they fall through and remain on the old role for the
-- DELETE on step 8 to cascade-clean.
WITH legacy AS (
  SELECT cd."id"        AS designation_id,
         cd."chapterId" AS chapter_id,
         ROW_NUMBER() OVER (PARTITION BY cd."chapterId" ORDER BY cd."order" ASC, cd."createdAt" ASC) AS rn
  FROM "ChapterDesignation" cd
  JOIN "RoleDefinition" rd_old ON rd_old."id" = cd."roleDefinitionId"
  WHERE rd_old."slug" = 'silver-sponsors'
),
mapped AS (
  SELECT
    legacy.designation_id,
    legacy.chapter_id,
    CASE
      WHEN legacy.rn IN (1, 2) THEN 'silver-sponsor-1'
      WHEN legacy.rn IN (3, 4) THEN 'silver-sponsor-2'
      WHEN legacy.rn IN (5, 6) THEN 'silver-sponsor-3'
      ELSE NULL
    END AS new_slug,
    CASE
      WHEN legacy.rn IN (1, 3, 5) THEN 1
      WHEN legacy.rn IN (2, 4, 6) THEN 2
      ELSE NULL
    END AS new_order
  FROM legacy
)
UPDATE "ChapterDesignation" cd
SET "roleDefinitionId" = rd_new."id",
    "order"            = mapped.new_order,
    "updatedAt"        = NOW()
FROM mapped
JOIN "RoleDefinition" rd_new
  ON rd_new."chapterId" = mapped.chapter_id
 AND rd_new."slug"      = mapped.new_slug
WHERE cd."id" = mapped.designation_id
  AND mapped.new_slug IS NOT NULL;

-- ─── 7. Delete cloned slide_49 entries ───────────────────────
-- Older sandbox chapters may have clone copies created by the
-- "Add another instance" flow (slide_49_silver_sponsor_announce__clone1
-- etc). They belong to the legacy single-mapping pattern and are
-- now redundant.
DELETE FROM "SlideDefinition"
WHERE "slideKey" LIKE 'slide_49_silver_sponsor_announce__clone%';

-- ─── 8. Drop the legacy "Silver Sponsors" role ───────────────
-- ON DELETE CASCADE on RoleDefinition takes any leftover
-- ChapterDesignation rows + RoleSlideMapping rows with it. Safe
-- because step 6 has already migrated the rows we want to keep.
DELETE FROM "RoleDefinition"
WHERE "slug" = 'silver-sponsors';
