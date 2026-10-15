-- DATA LOSS: rollback permanently deletes all R&T upload log rows and their
-- ownership/expiry records. Existing artifacts become inaccessible. Export logs
-- before any approved rollback. This script does not delete presentation files.
-- Explicit controller authorization required outside owned synthetic scratch.
DROP TABLE "RntUploadLog";
