-- AlterTable
ALTER TABLE "ChapterTheme" ADD COLUMN     "settings" JSONB;

-- CreateTable
CREATE TABLE "ChapterThemePreset" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "brand" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,

    CONSTRAINT "ChapterThemePreset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChapterThemePreset_chapterId_idx" ON "ChapterThemePreset"("chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterThemePreset_chapterId_name_key" ON "ChapterThemePreset"("chapterId", "name");

-- AddForeignKey
ALTER TABLE "ChapterThemePreset" ADD CONSTRAINT "ChapterThemePreset_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one active preset per chapter (partial unique index; Prisma cannot express it).
CREATE UNIQUE INDEX "ChapterThemePreset_chapterId_active_key" ON "ChapterThemePreset"("chapterId") WHERE "isActive";
