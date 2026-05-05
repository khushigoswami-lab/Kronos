-- Round 6 C30+C31 — flip Visitor Host Lead (LVH) + Mentor Coordinator
-- to sponsor_card template (dash + bottom-weighted layout).
--
-- LVH has no RoleSlideMapping row in Kronos prod — INSERT it.
-- Mentor Coordinator has a row with multi_person — UPDATE it.
-- Idempotent: NOT EXISTS guard on insert, IS DISTINCT FROM on update.

-- Step 1: Ensure LVH has a RoleSlideMapping row pointing at slide_14
-- NOTE: RoleSlideMapping schema has only createdAt — no updatedAt column.
INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideId", "templateKey", "displayMode", "displayOrder", "createdAt")
SELECT
  gen_random_uuid(),
  rd.id,
  'slide_14_visitor_host_lead',
  'sponsor_card',
  'COMPANY_INFO'::"SlideDisplayMode",
  0,
  NOW()
FROM "RoleDefinition" rd
WHERE rd.slug = 'lvh'
  AND NOT EXISTS (
    SELECT 1 FROM "RoleSlideMapping" rsm
    WHERE rsm."roleDefinitionId" = rd.id
      AND rsm."slideId" = 'slide_14_visitor_host_lead'
  );

-- Step 2: Update mentor-coordinator mapping → sponsor_card
UPDATE "RoleSlideMapping" rsm
SET "templateKey" = 'sponsor_card'
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug = 'mentor-coordinator'
  AND rsm."slideId" = 'slide_22_mentor_coordinator'
  AND rsm."templateKey" IS DISTINCT FROM 'sponsor_card';

-- Step 3 (optional consistency): align mapping displayMode with role displayMode
UPDATE "RoleSlideMapping" rsm
SET "displayMode" = 'ROLE_TITLE'::"SlideDisplayMode"
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug = 'mentor-coordinator'
  AND rsm."slideId" = 'slide_22_mentor_coordinator'
  AND rsm."displayMode"::text IS DISTINCT FROM 'ROLE_TITLE';

-- Step 4: Existing LVH update path (in case row already exists from a prior partial run)
UPDATE "RoleSlideMapping" rsm
SET "templateKey" = 'sponsor_card', "displayMode" = 'COMPANY_INFO'::"SlideDisplayMode"
FROM "RoleDefinition" rd
WHERE rsm."roleDefinitionId" = rd.id
  AND rd.slug = 'lvh'
  AND rsm."slideId" = 'slide_14_visitor_host_lead'
  AND (rsm."templateKey" IS DISTINCT FROM 'sponsor_card'
       OR rsm."displayMode"::text IS DISTINCT FROM 'COMPANY_INFO');
