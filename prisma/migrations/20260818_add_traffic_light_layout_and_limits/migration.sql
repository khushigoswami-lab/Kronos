-- Add TRAFFIC_LIGHT_FORMAT to PptLayoutOption enum
ALTER TYPE "PptLayoutOption" ADD VALUE IF NOT EXISTS 'TRAFFIC_LIGHT_FORMAT';

-- Multi-select member connections
CREATE TABLE IF NOT EXISTS "MemberConnection" (
    "id" TEXT NOT NULL,
    "fromMemberId" TEXT NOT NULL,
    "toMemberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MemberConnection_fromMemberId_toMemberId_key" ON "MemberConnection"("fromMemberId", "toMemberId");
CREATE INDEX IF NOT EXISTS "MemberConnection_fromMemberId_idx" ON "MemberConnection"("fromMemberId");
CREATE INDEX IF NOT EXISTS "MemberConnection_toMemberId_idx" ON "MemberConnection"("toMemberId");

DO $$ BEGIN
  ALTER TABLE "MemberConnection" ADD CONSTRAINT "MemberConnection_fromMemberId_fkey" FOREIGN KEY ("fromMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberConnection" ADD CONSTRAINT "MemberConnection_toMemberId_fkey" FOREIGN KEY ("toMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
