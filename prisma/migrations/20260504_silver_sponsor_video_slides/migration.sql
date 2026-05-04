-- Part 1: Change RoleSlideMapping.templateKey from sponsor_video_sequence → presenter_card
-- for the 6 Silver Sponsor A–F designation mappings.
UPDATE "RoleSlideMapping" rsm
SET "templateKey" = 'presenter_card'
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug IN (
    'silver-sponsor-a', 'silver-sponsor-b', 'silver-sponsor-c',
    'silver-sponsor-d', 'silver-sponsor-e', 'silver-sponsor-f'
  )
  AND rsm."templateKey" = 'sponsor_video_sequence';

-- Part 2: Insert 6 new STATIC video SlideDefinitions, one per A–F slot,
-- placed immediately after each name-card slide.
DO $$
DECLARE
  cid  TEXT := '612ceca3-d861-473f-981e-45e24f249c9b';
  ord_07b INTEGER;
  ord_07a INTEGER;
  ord_07f INTEGER;
  ord_07e INTEGER;
  ord_07d INTEGER;
  ord_07c INTEGER;
  sec_07a TEXT;
  sec_07b TEXT;
  sec_07c TEXT;
  sec_07d TEXT;
  sec_07e TEXT;
  sec_07f TEXT;
BEGIN
  -- Capture original displayOrder and section values before any mutations.
  SELECT "displayOrder", section INTO ord_07a, sec_07a FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07a_silver_sponsor_a' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07b, sec_07b FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07b_silver_sponsor_b' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07c, sec_07c FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07c_silver_sponsor_c' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07d, sec_07d FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07d_silver_sponsor_d' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07e, sec_07e FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07e_silver_sponsor_e' AND "chapterId" = cid;
  SELECT "displayOrder", section INTO ord_07f, sec_07f FROM "SlideDefinition"
    WHERE "slideKey" = 'slide_07f_silver_sponsor_f' AND "chapterId" = cid;

  -- Guard: fail loudly if any name-card slide is missing
  IF ord_07a IS NULL THEN RAISE EXCEPTION 'slide_07a_silver_sponsor_a not found for chapterId %', cid; END IF;
  IF ord_07b IS NULL THEN RAISE EXCEPTION 'slide_07b_silver_sponsor_b not found for chapterId %', cid; END IF;
  IF ord_07c IS NULL THEN RAISE EXCEPTION 'slide_07c_silver_sponsor_c not found for chapterId %', cid; END IF;
  IF ord_07d IS NULL THEN RAISE EXCEPTION 'slide_07d_silver_sponsor_d not found for chapterId %', cid; END IF;
  IF ord_07e IS NULL THEN RAISE EXCEPTION 'slide_07e_silver_sponsor_e not found for chapterId %', cid; END IF;
  IF ord_07f IS NULL THEN RAISE EXCEPTION 'slide_07f_silver_sponsor_f not found for chapterId %', cid; END IF;

  -- Process in DESCENDING displayOrder (07b first, 07c last) so shifts
  -- don't cascade into slides we haven't processed yet.
  -- Each step: shift all slides above the name-card up by 1, then insert video slide at name_card+1.

  -- 07b (highest displayOrder among A/B pair in Weekly Presentation ~134)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07b_silver_sponsor_b_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07b;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07b_silver_sponsor_b_video', 'Silver Sponsor B Video',
       'STATIC', sec_07b, 'video', ord_07b + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

  -- 07a (~132)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07a_silver_sponsor_a_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07a;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07a_silver_sponsor_a_video', 'Silver Sponsor A Video',
       'STATIC', sec_07a, 'video', ord_07a + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

  -- 07f (~98)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07f_silver_sponsor_f_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07f;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07f_silver_sponsor_f_video', 'Silver Sponsor F Video',
       'STATIC', sec_07f, 'video', ord_07f + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

  -- 07e (~97)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07e_silver_sponsor_e_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07e;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07e_silver_sponsor_e_video', 'Silver Sponsor E Video',
       'STATIC', sec_07e, 'video', ord_07e + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

  -- 07d (~85)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07d_silver_sponsor_d_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07d;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07d_silver_sponsor_d_video', 'Silver Sponsor D Video',
       'STATIC', sec_07d, 'video', ord_07d + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

  -- 07c (lowest, ~84)
  IF NOT EXISTS (SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = cid AND "slideKey" = 'slide_07c_silver_sponsor_c_video') THEN
    UPDATE "SlideDefinition" SET "displayOrder" = "displayOrder" + 1
      WHERE "chapterId" = cid AND "displayOrder" > ord_07c;
    INSERT INTO "SlideDefinition"
      (id, "chapterId", "slideKey", label, "slideType", section, "templateKey", "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), cid, 'slide_07c_silver_sponsor_c_video', 'Silver Sponsor C Video',
       'STATIC', sec_07c, 'video', ord_07c + 1, false, false, '{}'::jsonb, NOW(), NOW());
  END IF;

END $$;
