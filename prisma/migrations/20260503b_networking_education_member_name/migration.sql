--
-- C10 (2026-05-03) — Networking Education slide should render member as
-- name + photo only (no role under name, no category, no company).
--
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug = 'networking-education'
  AND "displayMode" <> 'MEMBER_NAME';
