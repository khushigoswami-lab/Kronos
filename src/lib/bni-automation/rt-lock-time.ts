/**
 * R&T lock - app-side time helper.
 *
 * The worker owns the lock's clock (worker/src/utils/rt-lock-time.ts: cycle, window,
 * quiet period). The app only needs to answer one question for a deck request: which
 * meeting is it for, on the CHAPTER's own calendar? That "YYYY-MM-DD" is the key the
 * worker stamps on the lock job (`resultData.rtLock.meetingDate`), so the two sides must
 * derive it the same way: the chapter's timezone, never the host's.
 *
 * This file is deliberately self-contained (it does not import `@/lib/ppt/cutoff-timestamp`):
 * the lock lookup must not break if a test or a caller stubs that module, and the contract is
 * pinned by fixtures in __tests__/rt-lock-time.test.ts that match the worker's instants.
 */

// Constructing an Intl.DateTimeFormat is far more expensive than using one; build each once.
const ymdFormatters = new Map<string, Intl.DateTimeFormat>();

function ymdFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = ymdFormatters.get(timezone);
  if (!fmt) {
    // en-US + numeric parts read through formatToParts: independent of locale separators.
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    ymdFormatters.set(timezone, fmt);
  }
  return fmt;
}

/**
 * The calendar date of `instant` in `timezone`, as "YYYY-MM-DD".
 * Throws (RangeError) for an unknown timezone or an invalid Date rather than guessing.
 */
export function chapterLocalYmd(instant: Date, timezone: string): string {
  const parts: Record<string, string> = {};
  for (const part of ymdFormatter(timezone).formatToParts(instant)) parts[part.type] = part.value;
  const year = parts.year.padStart(4, "0");
  return `${year}-${parts.month}-${parts.day}`;
}
