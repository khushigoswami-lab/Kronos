-- C20 (2026-05-05) — seed slide_03a_birthdays per chapter.
-- Positioned between president_announcement (slide_75) and training_announcement (slide_76).
-- Uses slide_75_president_announcement_12.displayOrder + 1 as the target order.
-- Any slide whose displayOrder >= target is bumped by 1 first to avoid collisions.
-- Idempotent: WHERE NOT EXISTS guard prevents duplicate rows.

-- Step 1: bump slides that would collide with the new birthday slide's position
-- (those at displayOrder >= president_slide.displayOrder + 1 within the same chapter).
UPDATE "SlideDefinition" sd
SET "displayOrder" = sd."displayOrder" + 1,
    "updatedAt" = NOW()
WHERE sd."displayOrder" >= (
    SELECT COALESCE(
        (
            SELECT "displayOrder" + 1
            FROM "SlideDefinition"
            WHERE "chapterId" = sd."chapterId"
              AND "slideKey" = 'slide_75_president_announcement_12'
            LIMIT 1
        ),
        100
    )
)
AND sd."slideKey" != 'slide_03a_birthdays'
AND sd."chapterId" IN (SELECT id FROM "Chapter");

-- Step 2: insert birthday slide at president_slide.displayOrder + 1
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
    'slide_03a_birthdays',
    'Birthday Announcement',
    'RULES_BASED',
    'Announcements',
    'multi_person',
    COALESCE(
        (
            SELECT "displayOrder" + 1
            FROM "SlideDefinition"
            WHERE "chapterId" = c.id
              AND "slideKey" = 'slide_75_president_announcement_12'
            LIMIT 1
        ),
        100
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
      AND "slideKey" = 'slide_03a_birthdays'
);
