-- C7 correction (2026-05-03) — Add COMPANY_ONLY to SlideDisplayMode enum.
--
-- Must be a standalone migration: PostgreSQL does not allow using a newly
-- added enum value in the same transaction. The UPDATE statements that
-- consume COMPANY_ONLY are in migration 20260503g (next migration).
ALTER TYPE "SlideDisplayMode" ADD VALUE IF NOT EXISTS 'COMPANY_ONLY';
