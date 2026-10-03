-- Historical imports preserve the accepted commercial terms and never use
-- current quote pricing. Existing values, records and defaults remain intact.
ALTER TYPE "CheckoutQuoteContext" ADD VALUE IF NOT EXISTS 'LEGACY_RECOVERY';
ALTER TYPE "CheckoutQuoteTenurePolicy" ADD VALUE IF NOT EXISTS 'LEGACY_ACCEPTED_TERMS';
