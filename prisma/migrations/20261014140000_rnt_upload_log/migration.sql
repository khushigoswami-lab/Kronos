-- CreateTable
CREATE TABLE "RntUploadLog" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "downloadId" TEXT,
    "meetingDate" TEXT,
    "lockedAt" TIMESTAMP(3),
    "swappedCount" INTEGER NOT NULL DEFAULT 0,
    "notFoundCount" INTEGER NOT NULL DEFAULT 0,
    "unchangedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicatesCount" INTEGER NOT NULL DEFAULT 0,
    "slidesSkippedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RntUploadLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RntUploadLog_chapterId_idx" ON "RntUploadLog"("chapterId");
CREATE INDEX "RntUploadLog_createdAt_idx" ON "RntUploadLog"("createdAt");
CREATE UNIQUE INDEX "RntUploadLog_downloadId_key" ON "RntUploadLog"("downloadId");

-- AddForeignKey
ALTER TABLE "RntUploadLog" ADD CONSTRAINT "RntUploadLog_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DOWN
-- ALTER TABLE "RntUploadLog" DROP CONSTRAINT "RntUploadLog_chapterId_fkey";
-- DROP INDEX "RntUploadLog_createdAt_idx";
-- DROP INDEX "RntUploadLog_chapterId_idx";
-- DROP TABLE "RntUploadLog";
