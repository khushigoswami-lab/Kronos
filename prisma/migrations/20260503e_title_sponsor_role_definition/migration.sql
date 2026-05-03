-- C7 follow-up (2026-05-03) — Fix Title Sponsor RoleDefinition.displayMode.
--
-- designation-core.mjs resolves: role.displayMode || mapping.displayMode
-- The previous migration (20260503d) set RoleSlideMapping.displayMode = MEMBER_NAME
-- but RoleDefinition.displayMode = COMPANY_INFO still wins (role-level is checked first).
-- This migration sets the RoleDefinition row to MEMBER_NAME so the
-- name + photo only layout applies correctly.
--
-- Idempotent: WHERE condition makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode"
WHERE name = 'Title Sponsor'
  AND "displayMode" <> 'MEMBER_NAME';
