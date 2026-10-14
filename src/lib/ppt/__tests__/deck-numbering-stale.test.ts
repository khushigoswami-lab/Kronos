import { describe, it, expect } from "vitest";
import { isDeckNumberingStale, type CachedDeckNumbering } from "../deck-numbering-from-cache";

function cache(slideKeys: (string | null)[]): CachedDeckNumbering {
  return { slideKeys, slidesCount: slideKeys.length, generatedAt: "2026-10-14T05:00:00.000Z" };
}

describe("isDeckNumberingStale (K1.1 SC3)", () => {
  it("is not stale when nothing was generated yet", () => {
    expect(isDeckNumberingStale(null, ["a", "b"])).toBe(false);
    expect(isDeckNumberingStale(undefined, ["a", "b"])).toBe(false);
  });

  it("is not stale when the live order matches the generated deck", () => {
    expect(isDeckNumberingStale(cache(["a", "b", "c"]), ["a", "b", "c"])).toBe(false);
  });

  it("is stale after one slide moves down", () => {
    expect(isDeckNumberingStale(cache(["a", "b", "c"]), ["b", "a", "c"])).toBe(true);
  });

  it("is stale after a whole section moves (several slides change place)", () => {
    expect(isDeckNumberingStale(cache(["a", "b", "c", "d"]), ["c", "d", "a", "b"])).toBe(true);
  });

  it("collapses multi-page slides before comparing", () => {
    expect(isDeckNumberingStale(cache(["a", "w", "w", "w", "b"]), ["a", "w", "b"])).toBe(false);
    expect(isDeckNumberingStale(cache(["a", "w", "w", "w", "b"]), ["w", "a", "b"])).toBe(true);
  });

  it("ignores unrendered slides and slides added after the last generation", () => {
    // "empty" is enabled but rendered nothing; "fresh" was created after generating.
    expect(isDeckNumberingStale(cache(["a", "b"]), ["a", "empty", "b", "fresh"])).toBe(false);
  });

  it("is stale when a rendered slide was disabled, archived or removed since", () => {
    expect(isDeckNumberingStale(cache(["a", "b", "c"]), ["a", "c"])).toBe(true);
  });

  it("ignores null keys the cache could not trace to a slide definition", () => {
    expect(isDeckNumberingStale(cache([null, "a", null, "b"]), ["a", "b"])).toBe(false);
  });
});
