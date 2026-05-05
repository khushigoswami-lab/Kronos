-- Round 6 C39 — fix Kronos Weekly Presentation slide order.
-- Move Welcome Visitors (Copy) + Silver A/B (and videos) to sit between
-- Visitor Introductions (66) and VP Report Title (currently 67).
--
-- Idempotency: if the clone's displayOrder is already 67, skip.
-- Kronos-chapter-scoped: changes do not affect other chapters.

DO $$
DECLARE
  -- Chapter.id is text (cuid), not uuid — match the actual column type.
  kronos_id text := (SELECT id FROM "Chapter" WHERE slug = 'kronos');
  already_applied BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM "SlideDefinition"
    WHERE "chapterId" = kronos_id
      AND "slideKey" = 'slide_51_welcome_visitors__clone_1777957717428'
      AND "displayOrder" = 67
  ) INTO already_applied;

  IF already_applied THEN
    RAISE NOTICE 'Round 6 C39 already applied — skipping';
    RETURN;
  END IF;

  -- Step 1: shift everything >= 67 by +5 to make room
  UPDATE "SlideDefinition"
  SET "displayOrder" = "displayOrder" + 5, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id
    AND "displayOrder" >= 67;

  -- Step 2: place the 5 target slides at 67-71
  UPDATE "SlideDefinition" SET "displayOrder" = 67, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_51_welcome_visitors__clone_1777957717428';

  UPDATE "SlideDefinition" SET "displayOrder" = 68, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07a_silver_sponsor_a';

  UPDATE "SlideDefinition" SET "displayOrder" = 69, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07a_silver_sponsor_a_video';

  UPDATE "SlideDefinition" SET "displayOrder" = 70, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07b_silver_sponsor_b';

  UPDATE "SlideDefinition" SET "displayOrder" = 71, "updatedAt" = NOW()
  WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07b_silver_sponsor_b_video';

  RAISE NOTICE 'Round 6 C39 applied: 5 slides moved to displayOrder 67-71';
END $$;
