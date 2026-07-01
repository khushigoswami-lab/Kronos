-- Extend ChapterTheme with visual overlay fields:
--   bgOpacity: background image opacity (0.0–1.0)
--   Gradient overlay: enabled/color/opacity/direction
--   Chapter name text element: enabled/text/position/size/color
--   Accent line (below header): enabled/color/thickness

ALTER TABLE "ChapterTheme"
  ADD COLUMN "bgOpacity"          DOUBLE PRECISION,
  ADD COLUMN "gradientEnabled"    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "gradientColor"      TEXT,
  ADD COLUMN "gradientOpacity"    DOUBLE PRECISION,
  ADD COLUMN "gradientDir"        TEXT,
  ADD COLUMN "chapterNameEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "chapterName"        TEXT,
  ADD COLUMN "chapterNameXIn"     DOUBLE PRECISION,
  ADD COLUMN "chapterNameYIn"     DOUBLE PRECISION,
  ADD COLUMN "chapterNameSizePt"  DOUBLE PRECISION,
  ADD COLUMN "chapterNameColor"   TEXT,
  ADD COLUMN "accentLineEnabled"  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "accentLineColor"    TEXT,
  ADD COLUMN "accentLineThickIn"  DOUBLE PRECISION;
