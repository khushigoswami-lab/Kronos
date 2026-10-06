-- The staging database already has this enum, but the checked-in Prisma
-- schema and fresh environments previously described the column as TEXT.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MaritalStatus') THEN
    CREATE TYPE "MaritalStatus" AS ENUM ('MARRIED', 'UNMARRIED');
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'MemberProfile'
      AND column_name = 'maritalStatus'
      AND udt_name <> 'MaritalStatus'
  ) THEN
    ALTER TABLE "MemberProfile"
      ALTER COLUMN "maritalStatus" TYPE "MaritalStatus"
      USING (
        CASE UPPER(TRIM("maritalStatus"::text))
          WHEN 'MARRIED' THEN 'MARRIED'::"MaritalStatus"
          WHEN 'UNMARRIED' THEN 'UNMARRIED'::"MaritalStatus"
          WHEN 'SINGLE' THEN 'UNMARRIED'::"MaritalStatus"
          ELSE NULL
        END
      );
  END IF;
END $$;
