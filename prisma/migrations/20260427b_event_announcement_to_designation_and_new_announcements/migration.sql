-- ============================================================
-- Migration: Event Announcement → DESIGNATION + add two new
-- DESIGNATION slides (Announcement, Go Green Announcement).
-- Combined for atomicity since C8 + C9 share tables.
--
-- Locked role defaults (matches src/lib/role-defaults.mjs):
--   frequency=WEEKLY, displayMode=MEMBER_NAME,
--   maxPerSlide=8, allowMultiple=true, isActive=true.
--
-- Idempotent: every INSERT uses ON CONFLICT DO NOTHING and every
-- UPDATE has a guard predicate. Running this 5 times yields the
-- same final state as running it once.
-- ============================================================

-- ─── C8.1: Flip slide_78_event_announcement to DESIGNATION ────
-- Idempotent: WHERE clause skips already-migrated rows.
UPDATE "SlideDefinition"
SET "slideType" = 'DESIGNATION',
    -- DESIGNATION slides ignore catalog templateKey; the value
    -- comes from RoleSlideMapping.templateKey instead. Reset to
    -- '' so the row matches what `seedDefaultSlides` would write
    -- for a fresh chapter — keeps the column consistent.
    "templateKey" = '',
    "config"      = '{}'::jsonb,
    "updatedAt"   = NOW()
WHERE "slideKey" = 'slide_78_event_announcement'
  AND "slideType" <> 'DESIGNATION';

-- ─── C9.1: Insert SlideDefinition rows for the two new slides ─
-- For every existing chapter, append a SlideDefinition for
-- slide_63c_announcement and slide_63d_go_green_announcement.
-- displayOrder uses (current max + N) so ordering is stable
-- without colliding with chapter-level customizations.
-- ON CONFLICT (chapterId, slideKey) DO NOTHING => idempotent.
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
  'DESIGNATION'::"SlideType",
  'Announcements',
  '',                                     -- DESIGNATION: empty templateKey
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
  ('slide_63c_announcement',           'Announcement',           1),
  ('slide_63d_go_green_announcement',  'Go Green Announcement',  2)
) AS slide_data(slide_key, label, order_offset)
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;

-- ─── RoleDefinition seeding for C8 + C9 ──────────────────────
-- Insert RoleDefinition rows per chapter for the three new
-- DESIGNATION roles (event-announcement, announcement,
-- go-green-announcement). displayOrder is computed lazily from
-- the current max so we never collide with existing roles.
-- ON CONFLICT ("chapterId", "slug") DO NOTHING => idempotent.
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
  'WEEKLY'::"RoleFrequency",
  COALESCE(
    (SELECT MAX("displayOrder") FROM "RoleDefinition" WHERE "chapterId" = c.id),
    0
  ) + role_data.order_offset,
  true,                                   -- isActive
  8,                                      -- maxPerSlide
  'MEMBER_NAME'::"SlideDisplayMode",
  NOW(),
  NOW()
FROM "Chapter" c
CROSS JOIN (VALUES
  ('Event Announcement',     'event-announcement',     1),
  ('Announcement',           'announcement',           2),
  ('Go Green Announcement',  'go-green-announcement',  3)
) AS role_data(name, slug, order_offset)
ON CONFLICT ("chapterId", "slug") DO NOTHING;

-- ─── RoleSlideMapping seeding for C8 + C9 ────────────────────
-- Link each new RoleDefinition to its slide. templateKey =
-- 'multi_person' (per spec). slideId is the @unique key on
-- RoleSlideMapping, so ON CONFLICT(slideId) DO NOTHING gives us
-- idempotency without needing a composite key.
INSERT INTO "RoleSlideMapping" (
  "id", "roleDefinitionId", "slideId", "displayOrder",
  "displayMode", "templateKey", "createdAt"
)
SELECT
  gen_random_uuid(),
  rd.id,
  mapping_data.slide_id,
  1,
  'MEMBER_NAME'::"SlideDisplayMode",
  'multi_person',
  NOW()
FROM "RoleDefinition" rd
JOIN (VALUES
  ('event-announcement',     'slide_78_event_announcement'),
  ('announcement',           'slide_63c_announcement'),
  ('go-green-announcement',  'slide_63d_go_green_announcement')
) AS mapping_data(slug, slide_id) ON mapping_data.slug = rd."slug"
ON CONFLICT ("slideId") DO NOTHING;
