ALTER TABLE "RoleDefinition" ADD COLUMN IF NOT EXISTS "maxSlidePages" INTEGER;

-- Champions roles default to a 2-page overflow cap (matches generator default).
UPDATE "RoleDefinition"
SET "maxSlidePages" = 2
WHERE "slug" LIKE '%champion%'
  AND "maxSlidePages" IS NULL;
