import { describe, expect, it } from "vitest";
import { chapterThemeSettingsSchema } from "@/lib/ppt/chapter-theme-settings";
import {
  DEFAULT_KEEP_OUT_ZONE,
  DEFAULT_PAGE_NUMBER,
  PHOTO_SHAPE_OPTIONS,
  addKeepOutZone,
  mergeKeepOutZone,
  mergePageNumber,
  removeKeepOutZone,
  patchStoredSettings,
  withPageNumberIcon,
  withoutPageNumberIcon,
} from "../theme-settings-form";

const valid = (pageNumber: unknown) => chapterThemeSettingsSchema.safeParse({ pageNumber }).success;

describe("theme settings form helpers", () => {
  it("starts from a schema-valid default page number", () => {
    expect(valid(DEFAULT_PAGE_NUMBER)).toBe(true);
    expect(valid(mergePageNumber(null, { enabled: true }))).toBe(true);
  });

  it("keeps the number box inside the slide", () => {
    const moved = mergePageNumber(DEFAULT_PAGE_NUMBER, { xIn: 99 });
    expect(moved.xIn + moved.widthIn).toBeLessThanOrEqual(13.333 + 1e-9);
    const wide = mergePageNumber(DEFAULT_PAGE_NUMBER, { widthIn: 99 });
    expect(wide.xIn + wide.widthIn).toBeLessThanOrEqual(13.333 + 1e-9);
    const low = mergePageNumber(DEFAULT_PAGE_NUMBER, { yIn: 99, heightIn: 99 });
    expect(low.yIn + low.heightIn).toBeLessThanOrEqual(7.5 + 1e-9);
    expect(valid(low)).toBe(true);
  });

  it("clamps the font size to the schema range", () => {
    expect(mergePageNumber(DEFAULT_PAGE_NUMBER, { fontSizePt: 1 }).fontSizePt).toBe(6);
    expect(mergePageNumber(DEFAULT_PAGE_NUMBER, { fontSizePt: 500 }).fontSizePt).toBe(96);
  });

  it("adds an icon box next to the number box and removes it again", () => {
    const withIcon = withPageNumberIcon(DEFAULT_PAGE_NUMBER, "asset-1");
    expect(withIcon.iconAssetId).toBe("asset-1");
    expect(withIcon.iconXIn).toBeGreaterThanOrEqual(withIcon.xIn + withIcon.widthIn);
    expect(valid(withIcon)).toBe(true);

    const without = withoutPageNumberIcon(withIcon);
    expect(without).toMatchObject({
      iconAssetId: null,
      iconXIn: null,
      iconYIn: null,
      iconWidthIn: null,
      iconHeightIn: null,
    });
    expect(valid(without)).toBe(true);
  });

  it("merges into stored settings without dropping other or unknown keys", () => {
    const stored = { chromeMode: "BASE_LAYOUT", futureKey: 1, layoutOverrides: {} };
    expect(patchStoredSettings(stored, { fontFamily: "Arial" })).toEqual({
      chromeMode: "BASE_LAYOUT",
      futureKey: 1,
      layoutOverrides: {},
      fontFamily: "Arial",
    });
    expect(patchStoredSettings(null, { chromeMode: "BASE_LAYOUT" })).toEqual({ chromeMode: "BASE_LAYOUT" });
    expect(stored).not.toHaveProperty("fontFamily");
  });
});

describe("keep-out zone helpers", () => {
  const zones = (value: unknown) => chapterThemeSettingsSchema.safeParse({ keepOutZones: value }).success;

  it("starts from a schema-valid default zone and appends it", () => {
    expect(zones([DEFAULT_KEEP_OUT_ZONE])).toBe(true);
    const next = addKeepOutZone([]);
    expect(next).toEqual([DEFAULT_KEEP_OUT_ZONE]);
    expect(next[0]).not.toBe(DEFAULT_KEEP_OUT_ZONE);
  });

  it("stops adding at the maximum of 10 zones", () => {
    let list = [] as ReturnType<typeof addKeepOutZone>;
    for (let i = 0; i < 12; i++) list = addKeepOutZone(list);
    expect(list).toHaveLength(10);
    expect(zones(list)).toBe(true);
  });

  it("edits one zone, leaves the others, and keeps the box inside the slide", () => {
    const list = [DEFAULT_KEEP_OUT_ZONE, { xIn: 9, yIn: 0.1, widthIn: 4, heightIn: 1 }];
    const moved = mergeKeepOutZone(list, 1, { xIn: 99 });
    expect(moved[0]).toEqual(list[0]);
    expect(moved[1].xIn + moved[1].widthIn).toBeLessThanOrEqual(13.333 + 1e-9);
    const wide = mergeKeepOutZone(list, 0, { widthIn: 99, heightIn: 99 });
    expect(wide[0].xIn + wide[0].widthIn).toBeLessThanOrEqual(13.333 + 1e-9);
    expect(wide[0].yIn + wide[0].heightIn).toBeLessThanOrEqual(7.5 + 1e-9);
    const tiny = mergeKeepOutZone(list, 0, { widthIn: -3, heightIn: 0 });
    expect(tiny[0].widthIn).toBeGreaterThan(0);
    expect(tiny[0].heightIn).toBeGreaterThan(0);
    expect(zones(moved) && zones(wide) && zones(tiny)).toBe(true);
    expect(list[1].xIn).toBe(9); // input not mutated
  });

  it("removes one zone by index", () => {
    const a = { xIn: 0, yIn: 0, widthIn: 1, heightIn: 1 };
    const b = { xIn: 2, yIn: 2, widthIn: 1, heightIn: 1 };
    expect(removeKeepOutZone([a, b], 0)).toEqual([b]);
    expect(removeKeepOutZone([a, b], 5)).toEqual([a, b]);
  });

  it("offers the two photo shapes the packet names", () => {
    expect(PHOTO_SHAPE_OPTIONS).toEqual([
      { value: "", label: "As each layout says" },
      { value: "rect", label: "Rectangle, no border" },
    ]);
  });
});
