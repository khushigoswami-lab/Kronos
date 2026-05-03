--
-- C11 (2026-05-03) — Leadership Team slides (slide_11, slide_13) should
-- render member as name + photo only.
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug IN ('vice-president', 'secretary-treasurer')
  AND "displayMode" <> 'MEMBER_NAME';
