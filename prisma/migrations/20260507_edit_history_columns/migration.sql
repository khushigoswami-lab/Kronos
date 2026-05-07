-- R11 / M34 — Edit history columns for /slide-manager.
--
-- Adds:
--   * SlideDefinition.updatedBy
--   * RoleDefinition.updatedBy
--   * RoleSlideMapping.updatedAt + updatedBy   (was createdAt-only)
--   * ChapterDesignation.updatedBy
--
-- All four columns are nullable text — legacy rows pre-migration carry NULL,
-- and cron / system mutation paths intentionally leave updatedBy null so
-- unauthenticated paths don't crash. Idempotent so rerunning is safe.
--
-- RoleSlideMapping.updatedAt is backfilled from createdAt so the per-row
-- "last edited" badge in /slide-manager has a usable value for every existing
-- mapping immediately after deploy (instead of only after the next mutation).

ALTER TABLE "SlideDefinition" ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;
ALTER TABLE "RoleDefinition" ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;
ALTER TABLE "ChapterDesignation" ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;

ALTER TABLE "RoleSlideMapping" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
ALTER TABLE "RoleSlideMapping" ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;

-- Backfill RoleSlideMapping.updatedAt from createdAt for any rows where
-- it's still NULL (i.e. every pre-migration row).
UPDATE "RoleSlideMapping"
   SET "updatedAt" = "createdAt"
 WHERE "updatedAt" IS NULL;

-- Match the Prisma schema default (now()) so future inserts that omit the
-- column still get a value, and the @updatedAt trigger has something to
-- compare against.
ALTER TABLE "RoleSlideMapping"
  ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "RoleSlideMapping"
  ALTER COLUMN "updatedAt" SET NOT NULL;
