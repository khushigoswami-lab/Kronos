-- ============================================================
-- Migration: Add Powerteam Announcement (DESIGNATION) + Blank
-- Template (DATA_DRIVEN, clone source).
--
-- For Powerteam: the RoleDefinition already exists in prod
-- (slug='powerteam-announcement', created via /designations UI),
-- this migration only adds the SlideDefinition row + the
-- RoleSlideMapping linking the role to the slide. For chapters
-- where the role doesn't yet exist, the mapping insert is a
-- no-op (LEFT JOIN drops them) — the role can be added later
-- via /designations and re-running this migration is safe
-- (ON CONFLICT DO NOTHING).
--
-- Idempotent: every INSERT uses ON CONFLICT DO NOTHING.
-- ============================================================

-- ─── SlideDefinition: Powerteam Announcement (DESIGNATION) ────
-- One row per chapter. displayOrder pinned to (current max + 1)
-- per chapter so existing customizations are preserved.
INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "isEnabled", "isCustom", "config",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  'slide_80c_powerteam_announcement',
  'Powerteam Announcement',
  'DESIGNATION'::"SlideType",
  'Announcements',
  '',                                     -- DESIGNATION: empty templateKey
  COALESCE(
    (SELECT MAX("displayOrder") FROM "SlideDefinition" WHERE "chapterId" = c.id),
    0
  ) + 1,
  true,
  false,
  '{}'::jsonb,
  NOW(),
  NOW()
FROM "Chapter" c
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;

-- ─── SlideDefinition: Blank Template (DATA_DRIVEN, clone source) ────
-- Disabled by default — this is a clone source, not meant to render
-- in the deck. Admins clone it via /slide-manager and customize the
-- copy.
INSERT INTO "SlideDefinition" (
  "id", "chapterId", "slideKey", "label", "slideType", "section",
  "templateKey", "displayOrder", "isEnabled", "isCustom", "config",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  'slide_99_blank_template',
  'Blank Template (clone to start)',
  'DATA_DRIVEN'::"SlideType",
  'Templates',
  'blank',
  COALESCE(
    (SELECT MAX("displayOrder") FROM "SlideDefinition" WHERE "chapterId" = c.id),
    0
  ) + 2,
  false,                                  -- disabled: clone source only
  false,
  '{}'::jsonb,
  NOW(),
  NOW()
FROM "Chapter" c
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;

-- ─── RoleSlideMapping: Powerteam role → slide_80c ─────────────
-- Links the EXISTING powerteam-announcement role (created via
-- the /designations UI) to the new slide. Chapters that don't
-- have the role yet are silently skipped — re-running this
-- after the role is added picks up the mapping.
--
-- slideId is @unique on RoleSlideMapping, so ON CONFLICT(slideId)
-- gives us idempotency: if the slide is already mapped to any
-- role, we don't overwrite.
INSERT INTO "RoleSlideMapping" (
  "id", "roleDefinitionId", "slideId", "displayOrder",
  "displayMode", "templateKey", "createdAt"
)
SELECT
  gen_random_uuid(),
  rd.id,
  'slide_80c_powerteam_announcement',
  1,
  'COMPANY_INFO'::"SlideDisplayMode",
  'multi_person',
  NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'powerteam-announcement'
ON CONFLICT ("slideId") DO NOTHING;
