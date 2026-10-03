-- Pricing/binding snapshots are append-only. Only explicit lifecycle metadata may change.
CREATE FUNCTION protect_checkout_quote_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'ACCEPTED' OR OLD."acceptedCheckoutReferenceId" IS NOT NULL THEN
      RAISE EXCEPTION 'Accepted checkout quote history cannot be deleted' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'acceptedAt', 'acceptedCheckoutReferenceId', 'updatedAt'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'acceptedAt', 'acceptedCheckoutReferenceId', 'updatedAt']) THEN
    RAISE EXCEPTION 'Checkout quote snapshot is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD."status" = 'QUOTED' AND NEW."status" = 'ACCEPTED' THEN
    IF NEW."acceptedAt" IS NULL OR NEW."acceptedCheckoutReferenceId" IS NULL THEN
      RAISE EXCEPTION 'Accepted quote requires timestamp and checkout reference' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD."status" = 'QUOTED' AND NEW."status" IN ('EXPIRED', 'SUPERSEDED') THEN
    IF NEW."acceptedAt" IS NOT NULL OR NEW."acceptedCheckoutReferenceId" IS NOT NULL THEN
      RAISE EXCEPTION 'Unaccepted quote cannot gain acceptance metadata' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW."status" IS DISTINCT FROM OLD."status"
     OR NEW."acceptedAt" IS DISTINCT FROM OLD."acceptedAt"
     OR NEW."acceptedCheckoutReferenceId" IS DISTINCT FROM OLD."acceptedCheckoutReferenceId" THEN
    RAISE EXCEPTION 'Invalid checkout quote lifecycle transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER checkout_quote_snapshot_immutable
BEFORE UPDATE OR DELETE ON "CheckoutQuote"
FOR EACH ROW EXECUTE FUNCTION protect_checkout_quote_snapshot();
