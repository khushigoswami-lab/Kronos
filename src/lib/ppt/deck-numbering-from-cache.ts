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
