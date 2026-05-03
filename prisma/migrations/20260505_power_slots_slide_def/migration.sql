-- C18 (2026-05-05) — seed slide_46a_power_slots per chapter, isEnabled=false by default.
-- Power slots only render when admin has uploaded media and enabled the slide.
-- Idempotent: WHERE NOT EXISTS guard prevents duplicate rows.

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
    'slide_46a_power_slots',
    'Power Slot Media',
    'DATA_DRIVEN',
    'Weekly Presentation',
    'power_slot',
    COALESCE(
        (
            SELECT "displayOrder" + 1
            FROM "SlideDefinition"
            WHERE "chapterId" = c.id
              AND "slideKey" = 'slide_46_weekly_presentation'
            LIMIT 1
        ),
        47
    ),
    false,
    false,
    '{"power_slots":[]}'::jsonb,
    NOW(),
    NOW()
FROM "Chapter" c
WHERE NOT EXISTS (
    SELECT 1 FROM "SlideDefinition"
    WHERE "chapterId" = c.id
      AND "slideKey" = 'slide_46a_power_slots'
);
