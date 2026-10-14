-- Preserve the new override values before applying this rollback.
ALTER TABLE "Member"
DROP COLUMN "removedByAdminAt",
DROP COLUMN "removedByAdminReason";
