-- Convert MemberProfile.productPhotos from legacy text[] to jsonb to match
-- the Prisma schema (`productPhotos Json?`).
--
-- Background: the column was originally created as String[] (Postgres text[])
-- on prod; the schema was later changed to Json? but no migration was ever
-- authored, so prod ended up with a column type Prisma can't deserialize.
-- Symptom: PrismaClientKnownRequestError "Could not convert value [] of the
-- field `productPhotos` to type `Json`" when calling /api/ppt/auto-generate.
--
-- Idempotent: only converts when the current type is text[] (udt_name=_text).
-- Safe to run on databases where productPhotos is already jsonb (no-op).

DO $$
DECLARE
    current_udt text;
BEGIN
    SELECT udt_name INTO current_udt
    FROM information_schema.columns
    WHERE table_name = 'MemberProfile' AND column_name = 'productPhotos';

    IF current_udt = '_text' THEN
        ALTER TABLE "MemberProfile"
            ALTER COLUMN "productPhotos" DROP DEFAULT;
        ALTER TABLE "MemberProfile"
            ALTER COLUMN "productPhotos" TYPE jsonb
            USING (CASE WHEN "productPhotos" IS NULL THEN NULL ELSE to_jsonb("productPhotos") END);
        RAISE NOTICE 'productPhotos converted from text[] to jsonb';
    ELSE
        RAISE NOTICE 'productPhotos already %, no conversion needed', current_udt;
    END IF;
END $$;
