-- Fix slide_02b_phones_silent: change templateKey from title_only (which ignores image)
-- to image_slide with full_slide=true (so the uploaded image fills the slide).
-- Apply manually: change ROLLBACK -> COMMIT after reviewing output.
BEGIN;

\set chapter_id '612ceca3-d861-473f-981e-45e24f249c9b'

\echo '--- BEFORE ---'
SELECT "slideKey", "templateKey", config FROM "SlideDefinition"
WHERE "chapterId" = :'chapter_id' AND "slideKey" = 'slide_02b_phones_silent';

UPDATE "SlideDefinition"
SET "templateKey" = 'image_slide',
    config = jsonb_set(
        jsonb_set(
            COALESCE(config, '{}'::jsonb),
            '{full_slide}',
            '"true"'::jsonb
        ),
        '{title}',
        '""'::jsonb
    )
WHERE "chapterId" = :'chapter_id' AND "slideKey" = 'slide_02b_phones_silent';

\echo '--- AFTER ---'
SELECT "slideKey", "templateKey", config FROM "SlideDefinition"
WHERE "chapterId" = :'chapter_id' AND "slideKey" = 'slide_02b_phones_silent';

ROLLBACK;  -- Flip to COMMIT after review
