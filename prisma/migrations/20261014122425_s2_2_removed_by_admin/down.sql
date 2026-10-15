-- Preserve the new override values before applying this rollback.
ALTER TABLE "Member"
DROP COLUMN IF EXISTS "removedByAdminAt",
DROP COLUMN IF EXISTS "removedByAdminReason";
