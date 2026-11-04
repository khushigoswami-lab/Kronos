/** Pure helpers for export file names. */

/** The UTC calendar date as YYYY-MM-DD, so every viewer gets the same stamp. */
export function utcDateStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Safe file-name word: lower-case a-z and 0-9 groups joined by single hyphens, at most 60 characters.
 * Returns `fallback` when nothing usable is left (empty, null, or only non-Latin characters).
 */
export function fileNameSlug(value: string | null | undefined, fallback = "chapter"): string {
  const cleaned = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return cleaned || fallback;
}
