-- Add Chapter.pptLayoutOption (deck layout preset selection).

DO $$ BEGIN
  CREATE TYPE "PptLayoutOption" AS ENUM ('PPT_STANDARD', 'COMPLETE_DASHBOARD', 'EXECUTIVE_VIEW', 'MEMBER_VIEW', 'CHAPTER_SUMMARY', 'CUSTOM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Chapter" ADD COLUMN "pptLayoutOption" "PptLayoutOption" NOT NULL DEFAULT 'CUSTOM';

-- DOWN (manual rollback, not run by Prisma):
-- ALTER TABLE "Chapter" DROP COLUMN "pptLayoutOption";
-- DROP TYPE "PptLayoutOption";
