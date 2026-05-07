-- ============================================================
-- R11 M35 — Champions of the Month becomes a DESIGNATION.
--
-- VP wants to self-service Champions of the Month assignment via
-- /designations instead of static slide_37 with a single hard-coded
-- member. Auto-switches render by member count (Python template
-- `champions_auto`):
--   0 members  → empty placeholder
--   1 member   → sponsor_card-style (photo left + role/name right)
--   2 members  → 2 cols × 1 row grid
--   3 members  → 3 cols × 1 row grid
--   4 members  → 2 cols × 2 rows grid
--   5-6 members → 3 cols × 2 rows grid
--
-- Idempotent — every step is a no-op if already applied. Running
-- this migration N times converges on the same final state.
--
-- Scoped to ALL chapters (not just Kronos): the slide_37_champions
-- catalog entry is universal, so the conversion applies wherever
-- the slide exists. A specific chapter without that slideKey will
-- simply match 0 rows (safe).
-- ============================================================

-- ─── Step 1: Flip slide_37_champions to DESIGNATION ──────────────
-- Idempotent: WHERE clause skips already-migrated rows.
-- Reset templateKey to '' so the row matches what `seedDefaultSlides`
-- would write for a fresh DESIGNATION (templateKey lives on
-- RoleSlideMapping for DESIGNATION slides — see seedRoleDefaults.ts
-- and the Round 4 M9 conversion of slide_78 for precedent).
UPDATE "SlideDefinition"
SET "slideType"  = 'DESIGNATION',
    "templateKey" = '',
    "config"      = '{}'::jsonb,
    "updatedAt"   = NOW()
WHERE "slideKey" = 'slide_37_champions'
  AND "slideType" <> 'DESIGNATION';

-- ─── Step 2: Insert RoleDefinition per chapter ───────────────────
-- One "Champions of the Month" role per chapter (allowMultiple=true,
-- frequency=MONTHLY, displayMode=ROLE_TITLE so the subtitle row in
-- the single-member layout shows the role label / company info via
-- the COMPANY_INFO render path). maxPerSlide=6 caps the grid; if a
-- chapter assigns >6 members the generator splits or the template
-- falls back to a 6-grid (defensive cap inside Python).
-- ON CONFLICT ("chapterId", "slug") DO NOTHING => idempotent.
INSERT INTO "RoleDefinition" (
  "id", "chapterId", "name", "slug", "allowMultiple", "frequency",
  "displayOrder", "isActive", "maxPerSlide", "displayMode",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  'Champions of the Month',
  'champions-of-the-month',
  true,
  'MONTHLY'::"RoleFrequency",
  COALESCE(
    (SELECT MAX("displayOrder") FROM "RoleDefinition" WHERE "chapterId" = c.id),
    0
  ) + 1,
  true,
  6,
  'COMPANY_INFO'::"SlideDisplayMode",
  NOW(),
  NOW()
FROM "Chapter" c
ON CONFLICT ("chapterId", "slug") DO NOTHING;

-- ─── Step 3: Insert RoleSlideMapping linking role → slide ────────
-- templateKey = 'champions_auto' (the new auto-switching Python
-- template). slideId is @unique on RoleSlideMapping, so
-- ON CONFLICT(slideId) DO NOTHING gives us idempotency without a
-- composite key.
INSERT INTO "RoleSlideMapping" (
  "id", "roleDefinitionId", "slideId", "displayOrder",
  "displayMode", "templateKey", "createdAt"
)
SELECT
  gen_random_uuid(),
  rd.id,
  'slide_37_champions',
  1,
  'COMPANY_INFO'::"SlideDisplayMode",
  'champions_auto',
  NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'champions-of-the-month'
ON CONFLICT ("slideId") DO NOTHING;
