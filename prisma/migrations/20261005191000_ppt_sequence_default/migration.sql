ALTER TABLE "PptSequence" ADD COLUMN "isDefault" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "PptSequence_chapterId_default_key" ON "PptSequence"("chapterId") WHERE "isDefault";
