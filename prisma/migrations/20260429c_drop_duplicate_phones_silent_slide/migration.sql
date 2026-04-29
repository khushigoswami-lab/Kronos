-- ============================================================
-- Migration: Drop the duplicate "Please Keep Phones on Silent"
-- slide (slide_02b_phones_silent) and consolidate to the working
-- variant (slide_17c_phones_on_silent).
--
-- Background:
--   - slide_02b_phones_silent  type=DATA_DRIVEN  template=title_only
--     in TS catalog only — NOT in ppt-service/meeting_config.py.
--     Slide-manager exposed an image upload field but the
--     `title_only` template ignores image keys, so admins who
--     uploaded here saw their image silently dropped from the
--     deck. (User hit this during the 2026-04-28 demo.)
--   - slide_17c_phones_on_silent  type=DATA_DRIVEN  template=image_slide
--     in BOTH the TS catalog and meeting_config.py — renders the
--     image full-slide as intended.
--
-- This migration:
--   1. For chapters that have a slide_02b row with an image but
--      no slide_17c row yet: insert slide_17c carrying that image,
--      so the previously-uploaded image starts rendering.
--   2. For chapters that have BOTH rows: copy slide_02b's image
--      into slide_17c ONLY if slide_17c has no image yet (don't
--      clobber a manually-uploaded image).
--   3. Delete slide_02b rows.
--
-- Idempotent: re-running is a no-op once slide_02b is gone.
-- ============================================================

-- ─── 1. Insert slide_17c carrying slide_02b's image where slide_17c
--      doesn't exist yet ────────────────────────────────────────────
INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "isEnabled", "isCustom", "config",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  src."chapterId",
  'slide_17c_phones_on_silent',
  'Please Keep Phones on Silent',
  'DATA_DRIVEN'::"SlideType",
  'Extended LT',
  'image_slide',
  COALESCE(
    (SELECT MAX("displayOrder")
     FROM "SlideDefinition"
     WHERE "chapterId" = src."chapterId"),
    0
  ) + 1,
  src."isEnabled",
  false,
  -- Carry the image (and any other config) over from slide_02b.
  -- title_only's title field doesn't fit image_slide so drop it;
  -- keep image + full_slide flags.
  jsonb_build_object(
    'image',      src."config"->>'image',
    'full_slide', COALESCE(src."config"->>'full_slide', 'true')
  ),
  NOW(),
  NOW()
FROM "SlideDefinition" src
WHERE src."slideKey" = 'slide_02b_phones_silent'
  AND src."config" ? 'image'
  AND NOT EXISTS (
    SELECT 1 FROM "SlideDefinition" dst
    WHERE dst."chapterId" = src."chapterId"
      AND dst."slideKey" = 'slide_17c_phones_on_silent'
  )
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;

-- ─── 2. For chapters that ALREADY have slide_17c, copy the image
--      from slide_02b only if slide_17c has none (don't overwrite
--      a manually-uploaded image) ─────────────────────────────────
UPDATE "SlideDefinition" dst
SET "config" = jsonb_set(
      COALESCE(dst."config", '{}'::jsonb),
      '{image}',
      to_jsonb(src."config"->>'image'),
      true
    ),
    "updatedAt" = NOW()
FROM "SlideDefinition" src
WHERE dst."slideKey"  = 'slide_17c_phones_on_silent'
  AND src."slideKey"  = 'slide_02b_phones_silent'
  AND src."chapterId" = dst."chapterId"
  AND src."config" ? 'image'
  AND COALESCE(dst."config"->>'image', '') = '';

-- ─── 3. Delete the buggy duplicate ─────────────────────────────
DELETE FROM "SlideDefinition" WHERE "slideKey" = 'slide_02b_phones_silent';
