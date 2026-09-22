-- CreateEnum
CREATE TYPE "ChapterAccessKind" AS ENUM ('PRIMARY', 'SUPPORTING');

-- CreateTable
CREATE TABLE "UserChapterAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "kind" "ChapterAccessKind" NOT NULL DEFAULT 'SUPPORTING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserChapterAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserChapterAccess_userId_chapterId_key" ON "UserChapterAccess"("userId", "chapterId");

-- CreateIndex
CREATE INDEX "UserChapterAccess_userId_idx" ON "UserChapterAccess"("userId");

-- CreateIndex
CREATE INDEX "UserChapterAccess_chapterId_idx" ON "UserChapterAccess"("chapterId");

-- AddForeignKey
ALTER TABLE "UserChapterAccess" ADD CONSTRAINT "UserChapterAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserChapterAccess" ADD CONSTRAINT "UserChapterAccess_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill PRIMARY access from existing User.chapterId links
INSERT INTO "UserChapterAccess" ("id", "userId", "chapterId", "kind", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, u."id", u."chapterId", 'PRIMARY', NOW(), NOW()
FROM "User" u
WHERE u."chapterId" IS NOT NULL
ON CONFLICT ("userId", "chapterId") DO NOTHING;
