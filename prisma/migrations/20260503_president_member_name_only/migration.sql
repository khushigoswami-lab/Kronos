-- C1 (2026-05-03) — President Announcement slides should render name + photo only.
--
-- Switches every chapter's "president" RoleDefinition.displayMode from
-- ROLE_TITLE → MEMBER_NAME so the per-member subtitle stops printing the
-- role name underneath each face. The slide title ("President Announcement
-- N") still provides context.
--
-- Idempotent: the WHERE displayMode <> 'MEMBER_NAME' predicate makes
-- re-running this migration a no-op for chapters that have already been
-- updated (e.g. ones whose admins flipped it manually before this shipped).
-- Without that predicate the UPDATE is still safe but does unnecessary
-- writes + bumps updatedAt for no reason.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug = 'president'
  AND "displayMode" <> 'MEMBER_NAME';
