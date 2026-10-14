import type { SlideRange } from "@/hooks/useSlideDefinitions";

/**
 * Cache shape persisted on Chapter.lastDeckNumbering. Written by
 * /api/ppt/auto-generate after a successful /generate-full response.
 *
 * `slideKeys` is aligned 1:1 with the rendered .pptx — index i (0-based)
 * is the SlideDefinition slideKey that produced position i+1 in the deck.
 * Values may be `null` for slides whose origin we couldn't trace back to a
 * SlideDefinition (built-in welcome cards or future template variants).
 */
export interface CachedDeckNumbering {
  slideKeys: (string | null)[];
  slidesCount: number;
  generatedAt: string;
}

/**
 * Convert the cached slideKeys-per-position list into a
 * `Record<slideKey, SlideRange>` map that matches the legacy
 * fetchSlideNumbering shape. Multi-page slides (weekly_presentation
 * iterating per-member, multi_person overflow chunks, power-slot
 * interleave) get the cumulative range across every position they own.
 *
 * SlideKeys present in the cache but with no matching position get
 * `{ start: 0, end: 0 }` — the same sentinel the UI already renders as a
 * dash, so disabled / unrendered rows continue to look correct.
 */
export function buildNumberingFromCache(
  cache: CachedDeckNumbering | null | undefined,
): Record<string, SlideRange> {
  if (!cache || !Array.isArray(cache.slideKeys)) return {};

  const ranges: Record<string, SlideRange> = {};
  cache.slideKeys.forEach((key, index) => {
    if (typeof key !== "string" || key.length === 0) return;
    const position = index + 1; // 1-based deck position
    const existing = ranges[key];
    if (!existing) {
      ranges[key] = { start: position, end: position };
    } else {
      ranges[key] = {
        start: Math.min(existing.start, position),
        end: Math.max(existing.end, position),
      };
    }
  });

  return ranges;
}

/**
 * K1.1: true when the "Slide N" numbers cached from the last generation no
 * longer match the live Slide Manager state.
 *
 * `currentSlideKeys` is the live order (SlideDefinition.displayOrder asc) of
 * the slides that can be rendered, i.e. not archived and enabled. The numbers
 * are stale when, over the slides both lists know, the order differs, or when
 * a slide that was rendered has since been disabled, archived or removed.
 * Slides added or enabled after the last generation have no cached position
 * and already render as a dash, so they do not count as stale here.
 *
 * Returns false when nothing has been generated yet (no cache): there are no
 * numbers to be out of date.
 */
export function isDeckNumberingStale(
  cache: CachedDeckNumbering | null | undefined,
  currentSlideKeys: readonly string[],
): boolean {
  if (!cache || !Array.isArray(cache.slideKeys)) return false;

  const cachedOrder: string[] = [];
  const seen = new Set<string>();
  for (const key of cache.slideKeys) {
    if (typeof key !== "string" || key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    cachedOrder.push(key);
  }

  const currentSet = new Set(currentSlideKeys);
  if (cachedOrder.some((key) => !currentSet.has(key))) return true;

  const currentCommon = currentSlideKeys.filter((key) => seen.has(key));
  return currentCommon.some((key, index) => key !== cachedOrder[index]);
}

/**
 * Type-narrowing helper for reading the JSON column off a Chapter row.
 * Returns null when the value is missing or doesn't conform.
 */
export function parseCachedDeckNumbering(
  raw: unknown,
): CachedDeckNumbering | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.slideKeys)) return null;
  const slideKeys = obj.slideKeys.filter(
    (k): k is string | null => k === null || typeof k === "string",
  );
  const slidesCount =
    typeof obj.slidesCount === "number" ? obj.slidesCount : slideKeys.length;
  const generatedAt =
    typeof obj.generatedAt === "string" ? obj.generatedAt : new Date(0).toISOString();
  return { slideKeys, slidesCount, generatedAt };
}
