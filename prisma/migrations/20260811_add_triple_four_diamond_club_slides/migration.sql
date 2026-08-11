-- Add Triple Diamond and Four Diamonds immediately after Double Diamond.
-- Complete chapters are no-ops. Partial chapters fail globally before any
-- displayOrder is changed so the migration never guesses at recovery order.

DO $$
DECLARE
  partial_chap RECORD;
  missing_anchor_chap RECORD;
  chap RECORD;
  double_order INTEGER;
BEGIN
  SELECT
    c.id,
    c.slug,
    COUNT(sd."slideKey")::INTEGER AS target_count
  INTO partial_chap
  FROM "Chapter" c
  LEFT JOIN "SlideDefinition" sd
    ON sd."chapterId" = c.id
   AND sd."slideKey" IN (
     'slide_20a_triple_diamond_club',
     'slide_20b_four_diamonds_club'
   )
  GROUP BY c.id, c.slug
  HAVING COUNT(sd."slideKey") = 1
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Partial Diamond club seed in chapter % (%): expected 0 or 2 target rows, found %',
      partial_chap.id,
      partial_chap.slug,
      partial_chap.target_count;
  END IF;

  SELECT c.id, c.slug
  INTO missing_anchor_chap
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1
    FROM "SlideDefinition" target
    WHERE target."chapterId" = c.id
      AND target."slideKey" IN (
        'slide_20a_triple_diamond_club',
        'slide_20b_four_diamonds_club'
      )
  )
    AND NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" anchor
      WHERE anchor."chapterId" = c.id
        AND anchor."slideKey" = 'slide_20_double_diamond_club'
    )
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Chapter % (%) is missing slide_20_double_diamond_club; cannot place Diamond club slides',
      missing_anchor_chap.id,
      missing_anchor_chap.slug;
  END IF;

  FOR chap IN
    SELECT c.id, c.slug
    FROM "Chapter" c
    WHERE NOT EXISTS (
      SELECT 1
      FROM "SlideDefinition" target
      WHERE target."chapterId" = c.id
        AND target."slideKey" IN (
          'slide_20a_triple_diamond_club',
          'slide_20b_four_diamonds_club'
        )
    )
    ORDER BY c.id
  LOOP
    SELECT anchor."displayOrder"
    INTO STRICT double_order
    FROM "SlideDefinition" anchor
    WHERE anchor."chapterId" = chap.id
      AND anchor."slideKey" = 'slide_20_double_diamond_club';

    UPDATE "SlideDefinition"
    SET
      "displayOrder" = "displayOrder" + 2,
      "updatedAt" = NOW()
    WHERE "chapterId" = chap.id
      AND "displayOrder" > double_order
      AND "slideKey" NOT IN (
        'slide_20a_triple_diamond_club',
        'slide_20b_four_diamonds_club'
      );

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
      chap.id,
      target.slide_key,
      target.label,
      'RULES_BASED'::"SlideType",
      'Clubs & Recognition',
      'multi_person',
      double_order + target.order_offset,
      true,
      false,
      '{}'::jsonb,
      NOW(),
      NOW()
    FROM (VALUES
      (
        'slide_20a_triple_diamond_club',
        'Triple Diamond Club Members (18-23 lifetime sponsors)',
        1
      ),
      (
        'slide_20b_four_diamonds_club',
        'Four Diamonds Club Members (24+ lifetime sponsors)',
        2
      )
    ) AS target(slide_key, label, order_offset)
    ON CONFLICT ("chapterId", "slideKey") DO NOTHING;
  END LOOP;
END $$;
