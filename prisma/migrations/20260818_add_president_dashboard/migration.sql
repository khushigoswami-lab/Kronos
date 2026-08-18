-- Add MeetingScript + PresidentTodo tables for the President Dashboard.

DO $$ BEGIN
  CREATE TYPE "PresidentTodoVisibility" AS ENUM ('ALL_MEMBERS', 'ROLE_HOLDERS');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "MeetingScript" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    CONSTRAINT "MeetingScript_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PresidentTodo" (
    "id" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "visibility" "PresidentTodoVisibility" NOT NULL DEFAULT 'ALL_MEMBERS',
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "completedBy" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PresidentTodo_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "MeetingScript" ADD CONSTRAINT "MeetingScript_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "PresidentTodo" ADD CONSTRAINT "PresidentTodo_chapterId_fkey"
    FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "MeetingScript_chapterId_idx" ON "MeetingScript"("chapterId");
CREATE INDEX IF NOT EXISTS "MeetingScript_chapterId_updatedAt_idx" ON "MeetingScript"("chapterId", "updatedAt");
CREATE INDEX IF NOT EXISTS "PresidentTodo_chapterId_isCompleted_idx" ON "PresidentTodo"("chapterId", "isCompleted");
CREATE INDEX IF NOT EXISTS "PresidentTodo_chapterId_displayOrder_idx" ON "PresidentTodo"("chapterId", "displayOrder");

-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE IF EXISTS "PresidentTodo";
-- DROP TABLE IF EXISTS "MeetingScript";
-- DROP TYPE IF EXISTS "PresidentTodoVisibility";
