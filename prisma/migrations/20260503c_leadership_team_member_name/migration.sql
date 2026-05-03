-- prisma/migrations/20260503c_leadership_team_member_name/migration.sql
--
-- C11 (2026-05-03, corrected 2026-05-03) — Leadership Team per-person slides
-- should render as name + photo only.
--
-- The group role slugs that generate individual per-person slides in the
-- Leadership Team section are 'leadership-team' (3 members: President, VP,
-- Sec/Treas) and 'leadership-team-st' (1 member: Sec/Treas alternate slot).
-- The prod DB was manually patched; this migration makes it permanent.
--
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug IN ('leadership-team', 'leadership-team-st', 'secretary-treasurer')
  AND "displayMode" <> 'MEMBER_NAME';
