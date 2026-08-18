-- PPT generation rate-limit audit log (5/day, 20/month per chapter).

CREATE TABLE IF NOT EXISTS "PptGenerationLog" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL,

    CONSTRAINT "PptGenerationLog_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "PptGenerationLog" ADD CONSTRAINT "PptGenerationLog_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "PptGenerationLog_chapterId_generatedAt_idx"
  ON "PptGenerationLog"("chapterId", "generatedAt");
