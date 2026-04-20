-- Migration: consolidate "Notable Networker" + "One Plus" into "Achievements".
-- Apply manually after review: change final ROLLBACK to COMMIT and re-run.
-- Safe to re-run: ON CONFLICT DO NOTHING on insert; UPDATEs are idempotent.
BEGIN;

\set chapter_id '612ceca3-d861-473f-981e-45e24f249c9b'

\echo '--- BEFORE: old roles + their mappings/assignments ---'
SELECT rd.id, rd.name, rd."displayOrder", rd."maxPerSlide",
       (SELECT COUNT(*) FROM "RoleSlideMapping" rsm WHERE rsm."roleDefinitionId" = rd.id) AS mappings,
       (SELECT COUNT(*) FROM "ChapterDesignation" cd WHERE cd."roleDefinitionId" = rd.id) AS assignments
FROM "RoleDefinition" rd
WHERE rd."chapterId" = :'chapter_id' AND rd.name IN ('Notable Networker', 'One Plus', 'Achievements');

-- Step 1: create Achievements role (if not already present)
-- Unique key: ("chapterId", slug)
INSERT INTO "RoleDefinition" (id, "chapterId", name, slug, "displayOrder", "maxPerSlide", "displayMode", "createdAt", "updatedAt")
VALUES (
    gen_random_uuid()::text,
    :'chapter_id',
    'Achievements',
    'achievements',
    COALESCE(
        (SELECT "displayOrder" FROM "RoleDefinition"
         WHERE "chapterId" = :'chapter_id' AND name = 'Notable Networker'),
        (SELECT COALESCE(MAX("displayOrder"), 0) + 1 FROM "RoleDefinition"
         WHERE "chapterId" = :'chapter_id')
    ),
    8,
    'ROLE_TITLE'::"SlideDisplayMode",
    NOW(), NOW()
)
ON CONFLICT ("chapterId", slug) DO NOTHING;

-- Step 2: re-point ChapterDesignation rows from old roles to Achievements
UPDATE "ChapterDesignation"
SET "roleDefinitionId" = (SELECT id FROM "RoleDefinition"
                          WHERE "chapterId" = :'chapter_id' AND name = 'Achievements')
WHERE "roleDefinitionId" IN (
    SELECT id FROM "RoleDefinition"
    WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus')
);

-- Step 3: re-point RoleSlideMapping rows similarly
UPDATE "RoleSlideMapping"
SET "roleDefinitionId" = (SELECT id FROM "RoleDefinition"
                          WHERE "chapterId" = :'chapter_id' AND name = 'Achievements')
WHERE "roleDefinitionId" IN (
    SELECT id FROM "RoleDefinition"
    WHERE "chapterId" = :'chapter_id' AND name IN ('Notable Networker', 'One Plus')
);

-- Step 4: delete now-empty old roles (no dangling FKs)
DELETE FROM "RoleDefinition"
WHERE "chapterId" = :'chapter_id'
  AND name IN ('Notable Networker', 'One Plus');

\echo '--- AFTER: Achievements role + mappings/assignments ---'
SELECT rd.id, rd.name, rd."displayOrder", rd."maxPerSlide",
       (SELECT COUNT(*) FROM "RoleSlideMapping" rsm WHERE rsm."roleDefinitionId" = rd.id) AS mappings,
       (SELECT COUNT(*) FROM "ChapterDesignation" cd WHERE cd."roleDefinitionId" = rd.id) AS assignments
FROM "RoleDefinition" rd
WHERE rd."chapterId" = :'chapter_id' AND rd.name IN ('Notable Networker', 'One Plus', 'Achievements');

ROLLBACK;  -- DRY RUN. Flip to COMMIT after reviewing the AFTER output.
