/**
 * Welcome-slide date formatting for PPT decks.
 * Display form matches the Python welcome template / historical decks:
 *   "30 - September - 2026"
 */

/** Format YYYY-MM-DD (or already-display text) for the welcome slide date line. */
export function formatWelcomeSlideDate(value: string, now = new Date()): string {
  const trimmed = value.trim();
  if (!trimmed) return formatWelcomeSlideDateFromDate(now);

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    return formatWelcomeSlideDateFromDate(new Date(year, month - 1, day));
  }

  // Already a human-readable date from meeting-data / older saves — keep as-is.
  return trimmed;
}

export function formatWelcomeSlideDateFromDate(date: Date): string {
  const month = date.toLocaleDateString("en-GB", { month: "long" });
  return `${date.getDate()} - ${month} - ${date.getFullYear()}`;
}
