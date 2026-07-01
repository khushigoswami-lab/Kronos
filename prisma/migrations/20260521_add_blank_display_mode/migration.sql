-- Add BLANK to SlideDisplayMode enum.
--
-- Standalone migration: PostgreSQL does not allow using a newly
-- added enum value in the same transaction as other operations.
ALTER TYPE "SlideDisplayMode" ADD VALUE IF NOT EXISTS 'BLANK';
