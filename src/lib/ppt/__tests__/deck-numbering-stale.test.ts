import { describe, it, expect } from "vitest";
import { isDeckNumberingStale as checkStale, type CachedDeckNumbering } from "../deck-numbering-from-cache";

function cache(slideKeys: (string | null)[]): CachedDeckNumbering {
  return { slideKeys, slidesCount: slideKeys.length, generatedAt: "2026-10-14T05:00:00.000Z",
    enabledDefinitions: [...new Set(slideKeys.filter((key): key is string => typeof key === "string"))]
      .map(slideKey => ({ slideKey, section: "Opening" })),
  };
}

function isDeckNumberingStale(value: CachedDeckNumbering | null | undefined, keys: string[]) {
  return checkStale(value, keys.map(slideKey => ({ slideKey, section: "Opening" })));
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

  it.each([
    ["new", "a", "b"], ["a", "new", "b"], ["a", "b", "new"],
  ])("is stale when a newly enabled or added key joins the live order: %j", (...live) => {
    expect(isDeckNumberingStale(cache(["a", "b"]), live)).toBe(true);
  });

  it("does not assume enabled keys absent from the cache will render nothing", () => {
    expect(isDeckNumberingStale(cache(["a", "b"]), ["a", "empty", "b", "fresh"])).toBe(true);
  });

  it("is stale for replaced membership and empty rendered caches with enabled slides", () => {
    expect(isDeckNumberingStale(cache(["a", "b"]), ["a", "replacement"])).toBe(true);
    expect(isDeckNumberingStale(cache([]), ["new"])).toBe(true);
    expect(isDeckNumberingStale(cache([]), [])).toBe(false);
  });

  it("is stale when a rendered slide was disabled, archived or removed since", () => {
    expect(isDeckNumberingStale(cache(["a", "b", "c"]), ["a", "c"])).toBe(true);
  });

  it("ignores null keys the cache could not trace to a slide definition", () => {
    expect(isDeckNumberingStale(cache([null, "a", null, "b"]), ["a", "b"])).toBe(false);
  });

  it("does not infer freshness from matching origins without a definition snapshot", () => {
    expect(isDeckNumberingStale({ slideKeys: ["a", "b"], slidesCount: 2, generatedAt: "legacy" }, ["a", "b"])).toBe(true);
  });
});
