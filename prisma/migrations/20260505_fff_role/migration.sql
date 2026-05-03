-- C19 (2026-05-05) — seed fastest-finger-first RoleDefinition, SlideDefinition,
-- and RoleSlideMapping per chapter.
-- Idempotent: WHERE NOT EXISTS guards prevent duplicate rows.

-- 1. Insert RoleDefinition per chapter
INSERT INTO "RoleDefinition" (
    "id",
    "chapterId",
    "name",
    "slug",
    "allowMultiple",
    "frequency",
    "displayMode",
    "displayOrder",
    "isActive",
    "maxPerSlide",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    c.id,
    'Fastest Finger First',
    'fastest-finger-first',
    true,
    'WEEKLY',
    'MEMBER_NAME',
    (SELECT COALESCE(MAX("displayOrder"), 0) + 1 FROM "RoleDefinition" WHERE "chapterId" = c.id),
    true,
    1,
    NOW(),
    NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
    SELECT 1 FROM "RoleDefinition"
    WHERE "chapterId" = c.id
      AND "slug" = 'fastest-finger-first'
);

-- 2. Insert SlideDefinition per chapter
-- Position: displayOrder = slide_66_referrals_testimonials.displayOrder + 1
-- If slide_66 doesn't exist, fall back to 83.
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
    c.id,
    'slide_60a_fastest_finger_first',
    'Fastest Finger First',
    'DESIGNATION',
    'Referrals & Testimonials',
    '',
    COALESCE(
        (
            SELECT "displayOrder" + 1
            FROM "SlideDefinition"
            WHERE "chapterId" = c.id
              AND "slideKey" = 'slide_66_referrals_testimonials'
            LIMIT 1
        ),
        83
    ),
    true,
    false,
    '{}'::jsonb,
    NOW(),
    NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
    SELECT 1 FROM "SlideDefinition"
    WHERE "chapterId" = c.id
      AND "slideKey" = 'slide_60a_fastest_finger_first'
);

-- 3. Insert RoleSlideMapping per RoleDefinition
INSERT INTO "RoleSlideMapping" (
    "id",
    "roleDefinitionId",
    "slideId",
    "displayOrder",
    "displayMode",
    "templateKey",
    "createdAt"
)
SELECT
    gen_random_uuid(),
    rd.id,
    'slide_60a_fastest_finger_first',
    1,
    'MEMBER_NAME',
    'single_person',
    NOW()
FROM "RoleDefinition" rd
WHERE rd."slug" = 'fastest-finger-first'
  AND NOT EXISTS (
    SELECT 1 FROM "RoleSlideMapping"
    WHERE "roleDefinitionId" = rd.id
      AND "slideId" = 'slide_60a_fastest_finger_first'
);
