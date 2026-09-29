-- Module: keep PPT visible on marketing but not buyable at signup
ALTER TABLE "Module" ADD COLUMN IF NOT EXISTS "purchasableAtSignup" BOOLEAN NOT NULL DEFAULT true;
UPDATE "Module" SET "purchasableAtSignup" = false WHERE "key" = 'ppt';

-- Voucher: optional short trial tenure (e.g. 1 month for ₹1 TL trial)
ALTER TABLE "Voucher" ADD COLUMN IF NOT EXISTS "trialTenureMonths" INTEGER;

-- Seed / upsert the 1-month Traffic Lights trial voucher (one use per chapter)
INSERT INTO "Voucher" (
  "id", "code", "description", "discountType", "discountValue", "isActive",
  "applicableModules", "maxUsesPerChapter", "trialTenureMonths", "createdAt", "updatedAt"
)
VALUES (
  'voucher-1rs-trial-0001',
  '1RS',
  '1-month Traffic Lights trial for ₹1 (one use per chapter)',
  'FIXED_TOTAL',
  1,
  true,
  ARRAY['traffic-lights']::text[],
  1,
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO UPDATE SET
  "description" = EXCLUDED."description",
  "discountType" = EXCLUDED."discountType",
  "discountValue" = EXCLUDED."discountValue",
  "isActive" = true,
  "applicableModules" = EXCLUDED."applicableModules",
  "maxUsesPerChapter" = 1,
  "trialTenureMonths" = 1,
  "updatedAt" = CURRENT_TIMESTAMP;
