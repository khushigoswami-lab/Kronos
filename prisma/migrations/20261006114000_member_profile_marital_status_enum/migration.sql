-- The staging database already has this enum, but the checked-in Prisma
-- schema and fresh environments previously described the column as TEXT.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type
    JOIN pg_namespace ON pg_namespace.oid = pg_type.typnamespace
    WHERE pg_namespace.nspname = current_schema()
      AND pg_type.typname = 'MaritalStatus'
  ) THEN
    CREATE TYPE "MaritalStatus" AS ENUM ('MARRIED', 'UNMARRIED');
  END IF;
END $$;

DO $$
DECLARE
  unexpected_values text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'MemberProfile'
      AND column_name = 'maritalStatus'
      AND udt_name <> 'MaritalStatus'
  ) THEN
    SELECT string_agg(
      DISTINCT quote_literal("maritalStatus"::text),
      ', ' ORDER BY quote_literal("maritalStatus"::text)
    )
      INTO unexpected_values
     FROM "MemberProfile"
     WHERE "maritalStatus" IS NOT NULL
       AND NULLIF(TRIM("maritalStatus"::text), '') IS NOT NULL
       AND UPPER(TRIM("maritalStatus"::text)) NOT IN ('MARRIED', 'UNMARRIED', 'SINGLE');

    IF unexpected_values IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot convert MemberProfile.maritalStatus; unexpected values: %', unexpected_values;
    END IF;

    ALTER TABLE "MemberProfile"
      ALTER COLUMN "maritalStatus" TYPE "MaritalStatus"
      USING (
        CASE
          WHEN NULLIF(TRIM("maritalStatus"::text), '') IS NULL THEN NULL
          ELSE CASE UPPER(TRIM("maritalStatus"::text))
            WHEN 'MARRIED' THEN 'MARRIED'::"MaritalStatus"
            WHEN 'UNMARRIED' THEN 'UNMARRIED'::"MaritalStatus"
            WHEN 'SINGLE' THEN 'UNMARRIED'::"MaritalStatus"
          END
        END
      );
  END IF;
END $$;
COMMIT;
