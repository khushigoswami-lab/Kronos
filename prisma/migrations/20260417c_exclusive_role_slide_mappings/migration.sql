-- ============================================================
-- Pre-flight: fail if any slideId is mapped to >1 role.
-- Resolve duplicates in the Designations UI before migrating.
-- ============================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "RoleSlideMapping"
    GROUP BY "slideId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate RoleSlideMapping.slideId rows exist. Resolve in Designations UI before migrating.';
  END IF;
END $$;

-- ============================================================
-- Delete invalid mappings (slides that are not DESIGNATION type)
-- ============================================================
DELETE FROM "RoleSlideMapping"
WHERE "slideId" IN (
  'slide_21c_one_plus',
  'slide_43_new_induction_member',
  'slide_78_event_announcement'
);

-- ============================================================
-- Drop slideTemplateKey column (catalog is now source of truth)
-- ============================================================
ALTER TABLE "RoleSlideMapping" DROP COLUMN "slideTemplateKey";

-- ============================================================
-- Swap unique constraint: drop old composite, add slideId-unique
-- ============================================================
ALTER TABLE "RoleSlideMapping" DROP CONSTRAINT IF EXISTS "RoleSlideMapping_roleDefinitionId_slideId_key";
DROP INDEX IF EXISTS "RoleSlideMapping_roleDefinitionId_slideId_key";

CREATE UNIQUE INDEX "RoleSlideMapping_slideId_key" ON "RoleSlideMapping"("slideId");
