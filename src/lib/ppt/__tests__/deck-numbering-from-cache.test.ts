import { describe, it, expect } from "vitest";
import {
  buildNumberingFromCache,
  parseCachedDeckNumbering,
} from "../deck-numbering-from-cache";

describe("buildNumberingFromCache (R12 — Python-authoritative numbering)", () => {
  it("returns an empty map when cache is null / undefined / malformed", () => {
    expect(buildNumberingFromCache(null)).toEqual({});
    expect(buildNumberingFromCache(undefined)).toEqual({});
    // @ts-expect-error — runtime guard against bogus shapes.
    expect(buildNumberingFromCache({ slideKeys: "not-an-array" })).toEqual({});
  });

  it("assigns a single position for slides that render exactly once", () => {
    const ranges = buildNumberingFromCache({
      slideKeys: ["slide_a", "slide_b", "slide_c"],
      slidesCount: 3,
      generatedAt: "2026-05-08T00:00:00.000Z",
    });
    expect(ranges).toEqual({
      slide_a: { start: 1, end: 1 },
      slide_b: { start: 2, end: 2 },
      slide_c: { start: 3, end: 3 },
    });
  });

  it("collapses multi-page slides into a single cumulative range", () => {
    // weekly_presentation interleaves per-member: 5 cards in this fixture.
    const ranges = buildNumberingFromCache({
      slideKeys: [
        "slide_pre",
        "slide_46_weekly",
        "slide_46_weekly",
        "slide_46_weekly",
        "slide_46_weekly",
        "slide_46_weekly",
        "slide_post",
      ],
      slidesCount: 7,
      generatedAt: "2026-05-08T00:00:00.000Z",
    });
    expect(ranges.slide_46_weekly).toEqual({ start: 2, end: 6 });
    expect(ranges.slide_pre).toEqual({ start: 1, end: 1 });
    expect(ranges.slide_post).toEqual({ start: 7, end: 7 });
  });

  it("keeps an interleaved slide's range even when its pages aren't contiguous", () => {
    // FFF is interleaved INTO R&T cards — origin alternates across positions.
    // The helper still returns min..max so /slide-manager shows a sensible
    // range while the real ordering lives in the deck.
    const ranges = buildNumberingFromCache({
      slideKeys: [
        "slide_66_rnt",
        "slide_60a_fff",
        "slide_66_rnt",
        "slide_60a_fff",
        "slide_66_rnt",
      ],
      slidesCount: 5,
      generatedAt: "2026-05-08T00:00:00.000Z",
    });
    expect(ranges.slide_66_rnt).toEqual({ start: 1, end: 5 });
    expect(ranges.slide_60a_fff).toEqual({ start: 2, end: 4 });
  });

  it("ignores null entries and empty strings (untraceable origins)", () => {
    const ranges = buildNumberingFromCache({
      slideKeys: ["slide_a", null, "", "slide_b"],
      slidesCount: 4,
      generatedAt: "2026-05-08T00:00:00.000Z",
    });
    expect(Object.keys(ranges).sort()).toEqual(["slide_a", "slide_b"]);
    expect(ranges.slide_a).toEqual({ start: 1, end: 1 });
    expect(ranges.slide_b).toEqual({ start: 4, end: 4 });
  });
});

describe("parseCachedDeckNumbering", () => {
  it("returns null for non-object inputs", () => {
    expect(parseCachedDeckNumbering(null)).toBeNull();
    expect(parseCachedDeckNumbering(undefined)).toBeNull();
    expect(parseCachedDeckNumbering("string")).toBeNull();
    expect(parseCachedDeckNumbering(42)).toBeNull();
  });

  it("returns null when slideKeys is missing or wrong type", () => {
    expect(parseCachedDeckNumbering({})).toBeNull();
    expect(parseCachedDeckNumbering({ slideKeys: "x" })).toBeNull();
  });

  it("preserves slideKeys + slidesCount + generatedAt from a well-formed cache", () => {
    const out = parseCachedDeckNumbering({
      slideKeys: ["a", "b", null],
      slidesCount: 3,
      generatedAt: "2026-05-08T12:00:00.000Z",
    });
    expect(out).toEqual({
      slideKeys: ["a", "b", null],
      slidesCount: 3,
      generatedAt: "2026-05-08T12:00:00.000Z",
    });
  });

  it("backfills slidesCount from slideKeys.length when missing", () => {
    const out = parseCachedDeckNumbering({
      slideKeys: ["a", "b"],
      generatedAt: "2026-05-08T12:00:00.000Z",
    });
    expect(out?.slidesCount).toBe(2);
  });

  it("round-trips the separate enabled definition snapshot including omitted roles", () => {
    const raw = { slideKeys: ["a", "b"], slidesCount: 2, generatedAt: "2026-10-15T08:00:00Z",
      enabledDefinitions: [{ slideKey: "a", section: "Opening" }, { slideKey: "empty", section: "Roles" },
        { slideKey: "b", section: "Closing" }] };
    expect(parseCachedDeckNumbering(JSON.parse(JSON.stringify(raw)))).toEqual(raw);
  });

  it.each([null, "bad", ["a"], [{ slideKey: "a" }], [{ slideKey: "", section: "Opening" }],
    [{ slideKey: "a", section: "Opening" }, { slideKey: "a", section: "Closing" }]])(
    "discards a malformed definition snapshot without dropping physical numbering: %j", enabledDefinitions => {
      expect(parseCachedDeckNumbering({ slideKeys: ["a"], slidesCount: 1, generatedAt: "legacy", enabledDefinitions }))
        .toEqual({ slideKeys: ["a"], slidesCount: 1, generatedAt: "legacy" });
    },
  );
});
