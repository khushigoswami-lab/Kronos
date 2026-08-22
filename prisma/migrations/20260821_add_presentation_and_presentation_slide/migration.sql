-- CreateTable
CREATE TABLE IF NOT EXISTS "Presentation" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "updatedBy" TEXT,

    CONSTRAINT "Presentation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PresentationSlide" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "masterLayoutId" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT,
    "background" JSONB NOT NULL DEFAULT '{}',
    "elements" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PresentationSlide_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Presentation_chapterId_idx" ON "Presentation"("chapterId");
CREATE INDEX IF NOT EXISTS "Presentation_chapterId_isArchived_idx" ON "Presentation"("chapterId", "isArchived");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PresentationSlide_presentationId_idx" ON "PresentationSlide"("presentationId");
CREATE INDEX IF NOT EXISTS "PresentationSlide_presentationId_displayOrder_idx" ON "PresentationSlide"("presentationId", "displayOrder");
CREATE INDEX IF NOT EXISTS "PresentationSlide_masterLayoutId_idx" ON "PresentationSlide"("masterLayoutId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Presentation_chapterId_fkey'
  ) THEN
    ALTER TABLE "Presentation" ADD CONSTRAINT "Presentation_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PresentationSlide_presentationId_fkey'
  ) THEN
    ALTER TABLE "PresentationSlide" ADD CONSTRAINT "PresentationSlide_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "Presentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PresentationSlide_masterLayoutId_fkey'
  ) THEN
    ALTER TABLE "PresentationSlide" ADD CONSTRAINT "PresentationSlide_masterLayoutId_fkey" FOREIGN KEY ("masterLayoutId") REFERENCES "MasterLayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
