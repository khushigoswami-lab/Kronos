-- Compatibility data backfill for existing chapters only. Preserve every
-- explicit prior value (including a malformed legacy value for Admin review).
-- New chapter creation is coordinated separately through its owned paths.
UPDATE "Chapter"
SET "settings" = COALESCE("settings", '{}'::jsonb) || jsonb_build_object('requireProfileOtp', false)
WHERE NOT (COALESCE("settings", '{}'::jsonb) ? 'requireProfileOtp');
