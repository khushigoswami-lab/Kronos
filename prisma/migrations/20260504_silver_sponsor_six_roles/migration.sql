-- C17 (2026-05-04) — Silver Sponsor restructure: add 6 individual roles A-F,
-- deprecate slot-based Silver Sponsor 2 + 3.
-- Idempotent via WHERE NOT EXISTS.

-- 1. Add 6 new RoleDefinitions per chapter (silver-sponsor-a through silver-sponsor-f)
DO $$
DECLARE
  suffix TEXT;
  suffix_name TEXT;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['a','b','c','d','e','f']
  LOOP
    suffix_name := UPPER(suffix);
    INSERT INTO "RoleDefinition" (
      "id", "chapterId", "name", "slug", "allowMultiple",
      "frequency", "displayMode", "isActive", "maxPerSlide",
      "displayOrder", "createdAt", "updatedAt"
    )
    SELECT
      gen_random_uuid(),
      c.id,
      'Silver Sponsor ' || suffix_name,
      'silver-sponsor-' || suffix,
      false,
      'WEEKLY'::"RoleFrequency",
      'ROLE_TITLE'::"SlideDisplayMode",
      true,
      1,
      0,
      NOW(),
      NOW()
    FROM "Chapter" c
    WHERE NOT EXISTS (
      SELECT 1 FROM "RoleDefinition"
      WHERE "chapterId" = c.id AND slug = 'silver-sponsor-' || suffix
    );
  END LOOP;
END;
$$;

-- 2. Add 6 new RoleSlideMappings (one per role, each pointing to its own slide)
-- Note: RoleSlideMapping.slideId has a UNIQUE constraint, so each slide can
-- only be mapped once. The 6 new slide IDs are unique per role.
DO $$
DECLARE
  suffix TEXT;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['a','b','c','d','e','f']
  LOOP
    INSERT INTO "RoleSlideMapping" (
      "id", "roleDefinitionId", "slideId", "displayOrder",
      "displayMode", "templateKey", "createdAt"
    )
    SELECT
      gen_random_uuid(),
      r.id,
      'slide_07' || suffix || '_silver_sponsor_' || suffix,
      1,
      'ROLE_TITLE'::"SlideDisplayMode",
      'sponsor_video_sequence',
      NOW()
    FROM "RoleDefinition" r
    WHERE r.slug = 'silver-sponsor-' || suffix
      AND NOT EXISTS (
        SELECT 1 FROM "RoleSlideMapping"
        WHERE "roleDefinitionId" = r.id
          AND "slideId" = 'slide_07' || suffix || '_silver_sponsor_' || suffix
      );
  END LOOP;
END;
$$;

-- 3. Add 6 new SlideDefinitions per chapter (isEnabled=false — admin opts in)
-- SlideDefinition uses slideKey (not slideId), and requires label, slideType,
-- section, templateKey columns.
DO $$
DECLARE
  suffix TEXT;
  suffix_name TEXT;
  max_order INT;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['a','b','c','d','e','f']
  LOOP
    suffix_name := UPPER(suffix);
    FOR max_order IN
      SELECT COALESCE(MAX(sd."displayOrder"), 7)
      FROM "SlideDefinition" sd
      JOIN "Chapter" c ON sd."chapterId" = c.id
    LOOP
      -- This is just to get the max per chapter below
      EXIT;
    END LOOP;

    INSERT INTO "SlideDefinition" (
      "id", "chapterId", "slideKey", "label", "slideType",
      "section", "templateKey", "displayOrder", "isEnabled",
      "isCustom", "config", "createdAt", "updatedAt"
    )
    SELECT
      gen_random_uuid(),
      c.id,
      'slide_07' || suffix || '_silver_sponsor_' || suffix,
      'Silver Sponsor ' || suffix_name,
      'DESIGNATION'::"SlideType",
      'Announcements & Sponsors',
      '',
      (
        SELECT COALESCE(MAX("displayOrder"), 7)
        FROM "SlideDefinition"
        WHERE "chapterId" = c.id
      ) + 1,
      false,
      false,
      '{}'::jsonb,
      NOW(),
      NOW()
    FROM "Chapter" c
    WHERE NOT EXISTS (
      SELECT 1 FROM "SlideDefinition"
      WHERE "chapterId" = c.id
        AND "slideKey" = 'slide_07' || suffix || '_silver_sponsor_' || suffix
    );
  END LOOP;
END;
$$;

-- 4. Soft-deprecate Silver Sponsor 2 and 3 (the slot-based roles, isActive=false, reversible)
-- Silver Sponsor 1 is the overview role and is kept active.
-- Silver Sponsor 4, 5, 6 are pre-existing numbered slots — also deprecate.
UPDATE "RoleDefinition"
SET "isActive" = false, "updatedAt" = NOW()
WHERE slug IN ('silver-sponsor-2', 'silver-sponsor-3')
  AND "isActive" = true;
