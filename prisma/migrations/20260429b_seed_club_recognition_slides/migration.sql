-- ============================================================
-- Migration: Seed missing Club Recognition SlideDefinition rows
-- (slide_18_silver_club, slide_19_vilfredo_club,
--  slide_20_double_diamond_club).
--
-- These three slides exist in src/lib/ppt-slides.ts SLIDE_CATALOG
-- as RULES_BASED + multi_person, but were never seeded into
-- SlideDefinition for the Kronos chapter (and possibly other
-- pre-existing chapters). Symptom post-MR-!70: Auto Generate
-- silently dropped the Club slides because the Node-side
-- buildEnabledDict() only includes slide_keys that have a
-- SlideDefinition row, and Python's strict-mode filter then
-- treats them as disabled.
--
-- Fix already applied to prod via SQL hotfix on 2026-04-28
-- during the live demo. This migration codifies that fix so:
--   - the prisma migration history is consistent with prod
--   - any chapter that hasn't been touched via the
--     slide-definitions endpoint since slide_18/19/20 entered
--     the catalog also gets them
--
-- Idempotent: ON CONFLICT DO NOTHING per (chapterId, slideKey).
--
-- Why isEnabled=true: these slides historically rendered with
-- the pre-strict-mode default (missing-key → True). Setting
-- isEnabled=true preserves that behavior. Chapters can disable
-- via /slide-manager later.
-- ============================================================

INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "isEnabled", "isCustom", "config",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  slide_data.slide_key,
  slide_data.label,
  'RULES_BASED'::"SlideType",
  'Clubs & Recognition',
  'multi_person',
  COALESCE(
    (SELECT MAX("displayOrder") FROM "SlideDefinition" WHERE "chapterId" = c.id),
    0
  ) + slide_data.order_offset,
  true,
  false,
  '{}'::jsonb,
  NOW(),
  NOW()
FROM "Chapter" c
CROSS JOIN (VALUES
  ('slide_18_silver_club',         'Silver Club Members (>=4 lifetime sponsors)',          1),
  ('slide_19_vilfredo_club',       'Vilfredo Club Members (>=8 lifetime sponsors)',        2),
  ('slide_20_double_diamond_club', 'Double Diamond Club Members (>=12 lifetime sponsors)', 3)
) AS slide_data(slide_key, label, order_offset)
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;
