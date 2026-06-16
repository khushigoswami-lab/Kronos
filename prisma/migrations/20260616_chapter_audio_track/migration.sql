-- CreateTable: ChapterAudioTrack
-- One row per chapter (@@unique on chapterId). Stores the chapter's uploaded
-- background music for the Weekly Presentation countdown. Served auth-gated
-- via /api/chapters/:id/audio-tracks/:trackId/stream.

CREATE TABLE "ChapterAudioTrack" (
    "id"        TEXT         NOT NULL,
    "chapterId" TEXT         NOT NULL,
    "filename"  TEXT         NOT NULL,
    "filePath"  TEXT         NOT NULL,
    "mimeType"  TEXT         NOT NULL,
    "sizeBytes" INTEGER      NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterAudioTrack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: enforce one track per chapter
CREATE UNIQUE INDEX "ChapterAudioTrack_chapterId_key" ON "ChapterAudioTrack"("chapterId");

-- AddForeignKey
ALTER TABLE "ChapterAudioTrack"
    ADD CONSTRAINT "ChapterAudioTrack_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
