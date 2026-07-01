-- Migration: add ChapterTheme table
-- One row per chapter; stores logo/header/footer/bg asset references,
-- positional defaults (slide-inches), and the chapter color palette.

CREATE TABLE "ChapterTheme" (
    "id"              TEXT NOT NULL,
    "chapterId"       TEXT NOT NULL,
    "logoAssetId"     TEXT,
    "logoXIn"         DOUBLE PRECISION,
    "logoYIn"         DOUBLE PRECISION,
    "logoWidthIn"     DOUBLE PRECISION,
    "headerAssetId"   TEXT,
    "headerHeightIn"  DOUBLE PRECISION,
    "headerEnabled"   BOOLEAN NOT NULL DEFAULT true,
    "footerAssetId"   TEXT,
    "footerHeightIn"  DOUBLE PRECISION,
    "footerEnabled"   BOOLEAN NOT NULL DEFAULT true,
    "bgAssetId"       TEXT,
    "bgFit"           TEXT,
    "bgEnabled"       BOOLEAN NOT NULL DEFAULT false,
    "colorPrimary"    TEXT,
    "colorSecondary"  TEXT,
    "colorAccent"     TEXT,
    "colorText"       TEXT,
    "colorBackground" TEXT,
    "updatedAt"       TIMESTAMP(3) NOT NULL,
    "updatedBy"       TEXT,

    CONSTRAINT "ChapterTheme_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChapterTheme_chapterId_key" ON "ChapterTheme"("chapterId");
CREATE INDEX "ChapterTheme_chapterId_idx" ON "ChapterTheme"("chapterId");

ALTER TABLE "ChapterTheme"
    ADD CONSTRAINT "ChapterTheme_chapterId_fkey"
    FOREIGN KEY ("chapterId")
    REFERENCES "Chapter"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
