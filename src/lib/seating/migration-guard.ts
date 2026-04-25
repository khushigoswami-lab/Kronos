/**
 * Returns true if the migration for this chapter should be skipped because
 * a PUBLISHED SeatingOrder already exists. Used by the one-shot migration
 * script to enforce idempotency.
 */
export function shouldSkipMigration(
  existingOrder: { id: string } | null | undefined
): boolean {
  return existingOrder != null;
}
