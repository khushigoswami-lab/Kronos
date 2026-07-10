-- ChapterTheme grew logo2*/logos columns in schema.prisma (multi-logo Brand
-- panel support) but no migration was ever committed for them, so any
-- environment built purely from `prisma migrate deploy` (bni-staging,
-- production) is missing these columns while the dev DB has them (synced via
-- an earlier ad-hoc `prisma db push`). This migration closes that drift.
ALTER TABLE "ChapterTheme"
  ADD COLUMN "logo2AssetId" TEXT,
  ADD COLUMN "logo2XIn" DOUBLE PRECISION,
  ADD COLUMN "logo2YIn" DOUBLE PRECISION,
  ADD COLUMN "logo2WidthIn" DOUBLE PRECISION,
  ADD COLUMN "logo2Opacity" DOUBLE PRECISION,
  ADD COLUMN "logos" JSONB;
