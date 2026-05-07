/**
 * R11 / M34 — pure helper that resolves a slide row's "last edited" badge
 * data given the raw timestamps + actor names from each related model.
 *
 * Why centralise: the GET /slide-definitions route has to compute the
 * effective edit-history for every row, including DESIGNATION rows where
 * the badge takes MAX of:
 *
 *   - SlideDefinition.updatedAt / updatedBy
 *   - latest RoleSlideMapping.updatedAt / updatedBy (linked by slideKey)
 *   - ChapterDesignation.updatedAt / updatedBy (latest, linked via role)
 *
 * Pulling the comparison out of the route keeps the SQL join layer
 * straightforward (just fetch the candidates) and lets us unit-test the
 * tie-breaking rules without a database.
 *
 * Tie-breaking:
 *   - The MAX of valid timestamps wins.
 *   - Among equal timestamps, slide > mapping > designation
 *     (slide is the most direct edit signal).
 *   - When no candidate has a usable timestamp, returns
 *     `{ updatedAt: null, updatedBy: null }` so the badge UI hides.
 *
 * Returns the chosen timestamp + the actor *name* paired with it (NOT the
 * id — the API already joins User to resolve names server-side so the
 * client doesn't have to).
 */

export interface EditHistoryCandidate {
  updatedAt: Date | string | null | undefined;
  /** Display name of the editor (already resolved from User.id), or null. */
  updatedBy: string | null | undefined;
}

export interface EditHistoryResolved {
  /** ISO string suitable for direct serialisation to the client, or null. */
  updatedAt: string | null;
  /** Display name of the editor that paired with the chosen timestamp. */
  updatedBy: string | null;
}

function toMillis(value: Date | string | null | undefined): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Pick the most recent edit history from the three candidate sources.
 * Ordering of `candidates` is meaningful for ties — pass them in
 * priority order (slide first, mapping second, designation third).
 */
export function resolveEditHistory(
  candidates: ReadonlyArray<EditHistoryCandidate>,
): EditHistoryResolved {
  let best: { ms: number; raw: Date | string; name: string | null } | null = null;
  for (const c of candidates) {
    if (!c) continue;
    const ms = toMillis(c.updatedAt);
    if (ms === null) continue;
    if (best === null || ms > best.ms) {
      best = {
        ms,
        raw: c.updatedAt as Date | string,
        name: c.updatedBy?.toString().trim() || null,
      };
    }
    // Equal-ms ties: keep the earlier-listed candidate (slide > mapping >
    // designation per the doc-comment ordering).
  }

  if (!best) return { updatedAt: null, updatedBy: null };
  return { updatedAt: toIsoString(best.raw), updatedBy: best.name };
}
