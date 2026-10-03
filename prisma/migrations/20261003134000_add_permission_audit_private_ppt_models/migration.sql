-- Additive foundation only. Existing published asset classifications are applied
-- separately from an exact, reviewed ChapterTheme reference inventory.
CREATE TYPE "LayoutAssetPublishingScope" AS ENUM ('PRIVATE_PPT', 'PUBLIC_CHAPTER_BRANDING', 'PUBLIC_APPROVED_MEDIA');

ALTER TABLE "LayoutAsset" ADD COLUMN "publishingScope" "LayoutAssetPublishingScope" NOT NULL DEFAULT 'PRIVATE_PPT';
CREATE INDEX "LayoutAsset_chapterId_publishingScope_idx" ON "LayoutAsset"("chapterId", "publishingScope");

CREATE TABLE "ChapterPermissionAudit" (
  "id" TEXT NOT NULL,
  "chapterId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "permissionKey" TEXT NOT NULL,
  "beforeJson" JSONB NOT NULL,
  "afterJson" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChapterPermissionAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChapterPermissionAudit_chapterId_createdAt_idx" ON "ChapterPermissionAudit"("chapterId", "createdAt");
CREATE INDEX "ChapterPermissionAudit_actorUserId_createdAt_idx" ON "ChapterPermissionAudit"("actorUserId", "createdAt");
ALTER TABLE "ChapterPermissionAudit" ADD CONSTRAINT "ChapterPermissionAudit_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChapterPermissionAudit" ADD CONSTRAINT "ChapterPermissionAudit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ChapterPptDraft" (
  "id" TEXT NOT NULL,
  "chapterId" TEXT NOT NULL,
  "payloadJson" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "updatedByUserId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChapterPptDraft_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChapterPptDraft_chapterId_key" ON "ChapterPptDraft"("chapterId");
CREATE INDEX "ChapterPptDraft_updatedByUserId_idx" ON "ChapterPptDraft"("updatedByUserId");
ALTER TABLE "ChapterPptDraft" ADD CONSTRAINT "ChapterPptDraft_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChapterPptDraft" ADD CONSTRAINT "ChapterPptDraft_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
