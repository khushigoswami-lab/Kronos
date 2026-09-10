-- AlterEnum
ALTER TYPE "BniReportType" ADD VALUE 'VISITOR';

-- CreateTable
CREATE TABLE "Visitor" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "visitDate" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "profession" TEXT,
    "invitedById" TEXT,
    "contactInfo" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Visitor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Visitor_chapterId_visitDate_idx" ON "Visitor"("chapterId", "visitDate");

-- AddForeignKey
ALTER TABLE "Visitor" ADD CONSTRAINT "Visitor_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visitor" ADD CONSTRAINT "Visitor_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

