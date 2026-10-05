import { describe, expect, it } from "vitest";
import { chapterThemeSettingsSchema } from "@/lib/ppt/chapter-theme-settings";
import {
  DEFAULT_PAGE_NUMBER,
  mergePageNumber,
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
