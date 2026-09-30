-- Allow Presentation Suite to be purchased at signup (full price; vouchers still
-- do not apply to ppt via applicableModules / voucher pricing split).
UPDATE "Module" SET "purchasableAtSignup" = true WHERE "key" = 'ppt';
