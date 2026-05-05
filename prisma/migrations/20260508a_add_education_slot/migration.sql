-- Round 7 C40 — Add Education Slot slide between Core Values and Networking Education.
-- Multi-asset slide: dispatches to video / image (non-full-bleed) / external_pptx.
-- Idempotent: NOT EXISTS guard. Per chapter, computes displayOrder relative to slide_33.

DO $$
DECLARE
  chap RECORD;
  base_order INTEGER;
BEGIN
  FOR chap IN SELECT id FROM "Chapter" LOOP
    SELECT "displayOrder" INTO base_order
    FROM "SlideDefinition"
    WHERE "chapterId" = chap.id AND "slideKey" = 'slide_33_core_values';

    IF base_order IS NULL THEN
      RAISE NOTICE 'Chapter % has no slide_33_core_values — skipping', chap.id;
      CONTINUE;
    END IF;

    -- Skip if Education Slot already exists for this chapter
    IF EXISTS (
      SELECT 1 FROM "SlideDefinition"
      WHERE "chapterId" = chap.id AND "slideKey" = 'slide_34_education_slot'
    ) THEN
      RAISE NOTICE 'Chapter % already has slide_34_education_slot — skipping', chap.id;
      CONTINUE;
    END IF;

    -- Shift all rows with displayOrder > slide_33's by +1 to make room
    UPDATE "SlideDefinition"
    SET "displayOrder" = "displayOrder" + 1, "updatedAt" = NOW()
    WHERE "chapterId" = chap.id
      AND "displayOrder" > base_order;

    -- Insert Education Slot at base_order + 1
    INSERT INTO "SlideDefinition" (
      "id", "chapterId", "slideKey", "label", "slideType", "section",
      "templateKey", "isEnabled", "isCustom", "displayOrder", "config",
      "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid(),
      chap.id,
      'slide_34_education_slot',
      'Education Slot',
      'DATA_DRIVEN',
      'Stats & Education',
      'education_slot',
      true,
      false,
      base_order + 1,
      '{}'::jsonb,
      NOW(),
      NOW()
    );

    RAISE NOTICE 'Chapter %: inserted slide_34_education_slot at displayOrder %', chap.id, base_order + 1;
  END LOOP;
END $$;
