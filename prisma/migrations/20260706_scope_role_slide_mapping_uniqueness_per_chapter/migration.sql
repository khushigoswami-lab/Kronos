-- DOWN (manual rollback, not run by Prisma):
-- DROP INDEX "RoleSlideMapping_chapterId_slideId_key";
-- ALTER TABLE "RoleSlideMapping" DROP CONSTRAINT "RoleSlideMapping_chapterId_fkey";
-- ALTER TABLE "RoleSlideMapping" DROP COLUMN "chapterId";
-- CREATE UNIQUE INDEX "RoleSlideMapping_slideId_key" ON "RoleSlideMapping"("slideId");
-- Note: rollback will fail if more than one chapter has been seeded since
-- this migration ran, since slideId collisions across chapters are exactly
-- what this migration was written to allow.

-- Fixes: RoleSlideMapping.slideId was globally @unique, but slideId values
-- come from the shared static role-defaults.mjs catalog and are reused by
-- every chapter's seed. That let only the first-ever chapter seed
-- successfully — every subsequent chapter (via /admin/chapters or /signup)
-- crashed seedDefaultRoles() with a unique-constraint violation. Scoping
-- uniqueness to (chapterId, slideId) matches the existing
-- RoleDefinition.@@unique([chapterId, slug]) pattern for the same kind of
-- catalog-derived data.

-- AlterTable: add chapterId, nullable first so we can backfill existing rows
ALTER TABLE "RoleSlideMapping" ADD COLUMN "chapterId" TEXT;

-- Backfill from the parent RoleDefinition (immutable 1:1 chapter ownership)
UPDATE "RoleSlideMapping" rsm
SET "chapterId" = rd."chapterId"
FROM "RoleDefinition" rd
WHERE rd.id = rsm."roleDefinitionId";

-- Now safe to enforce NOT NULL
ALTER TABLE "RoleSlideMapping" ALTER COLUMN "chapterId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "RoleSlideMapping" ADD CONSTRAINT "RoleSlideMapping_chapterId_fkey"
  FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DropIndex: the old global-uniqueness index
DROP INDEX "RoleSlideMapping_slideId_key";

-- CreateIndex: per-chapter uniqueness
CREATE UNIQUE INDEX "RoleSlideMapping_chapterId_slideId_key" ON "RoleSlideMapping"("chapterId", "slideId");
