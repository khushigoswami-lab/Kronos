import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHROME_MODES,
  DEFAULT_THEME_SETTINGS,
  chapterThemeSettingsSchema,
  defaultThemeSettings,
  parseThemeSettings,
} from "../chapter-theme-settings";

const UUID_A = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const UUID_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const pageNumber = {
  enabled: true,
  xIn: 12.062,
  yIn: 6.896,
  widthIn: 0.573,
  heightIn: 0.292,
  fontSizePt: 20,
  color: "#FFFFFF",
  bold: false,
  align: "right" as const,
  minDigits: 2 as const,
  iconAssetId: "asset-icon",
  iconXIn: 12.688,
  iconYIn: 6.66,
  iconWidthIn: 0.253,
  iconHeightIn: 0.333,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DEFAULT_THEME_SETTINGS", () => {
  it("is the LEGACY, no-op configuration", () => {
    expect(CHROME_MODES).toEqual(["LEGACY", "BASE_LAYOUT"]);
    expect(DEFAULT_THEME_SETTINGS).toEqual({
      chromeMode: "LEGACY",
      fontFamily: null,
      pageNumber: null,
      replaceBackgroundAssetIds: [],
      layoutOverrides: {},
      photoShape: null,
      keepOutZones: [],
    });
  });
});

describe("defaultThemeSettings", () => {
  it("returns a fresh, mutable copy of the defaults on every call", () => {
    const a = defaultThemeSettings();
    expect(a).toEqual(DEFAULT_THEME_SETTINGS);
    a.replaceBackgroundAssetIds.push("x");
    a.layoutOverrides[UUID_A] = UUID_B;
    expect(defaultThemeSettings()).toEqual(DEFAULT_THEME_SETTINGS);
    expect(DEFAULT_THEME_SETTINGS.replaceBackgroundAssetIds).toEqual([]);
  });
});

describe("chapterThemeSettingsSchema", () => {
  it("fills every default from an empty object", () => {
    expect(chapterThemeSettingsSchema.parse({})).toEqual(DEFAULT_THEME_SETTINGS);
  });

  it("does not share default containers between parses", () => {
    const a = chapterThemeSettingsSchema.parse({});
    a.replaceBackgroundAssetIds.push("x");
    a.layoutOverrides[UUID_A] = UUID_B;
    const b = chapterThemeSettingsSchema.parse({});
    expect(b.replaceBackgroundAssetIds).toEqual([]);
    expect(b.layoutOverrides).toEqual({});
    expect(DEFAULT_THEME_SETTINGS.replaceBackgroundAssetIds).toEqual([]);
  });

  it("accepts a full BASE_LAYOUT configuration and keeps provided values", () => {
    const input = {
      chromeMode: "BASE_LAYOUT" as const,
      fontFamily: "Arial",
      pageNumber,
      replaceBackgroundAssetIds: ["_seed/kronos-bg", "asset-2"],
      layoutOverrides: { [UUID_A]: UUID_B },
      photoShape: "rect" as const,
      keepOutZones: [{ xIn: 0.2, yIn: 0.1, widthIn: 4.5, heightIn: 1.2 }],
    };
    expect(chapterThemeSettingsSchema.parse(input)).toEqual(input);
  });

  it("fills partial page number defaults but keeps the geometry required", () => {
    const parsed = chapterThemeSettingsSchema.parse({
      pageNumber: { xIn: 1, yIn: 1, widthIn: 1, heightIn: 0.5, fontSizePt: 12, color: "#abcdef" },
    });
    expect(parsed.pageNumber).toMatchObject({
      enabled: true,
      bold: false,
      align: "right",
      minDigits: 1,
      iconAssetId: null,
      iconXIn: null,
      iconYIn: null,
      iconWidthIn: null,
      iconHeightIn: null,
    });
    expect(
      chapterThemeSettingsSchema.safeParse({ pageNumber: { color: "#abcdef" } }).success,
    ).toBe(false);
  });

  it("accepts lower-case hex colours", () => {
    expect(
      chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, color: "#3b48ae" } }).success,
    ).toBe(true);
  });

  it.each(["FFFFFF", "#FFF", "#GGGGGG", "#FFFFFFFF", "white", ""])(
    "rejects the bad colour %j",
    (color) => {
      expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, color } }).success).toBe(false);
    },
  );

  it.each([
    ["xIn past the slide width", { xIn: 13.5 }],
    ["negative xIn", { xIn: -0.1 }],
    ["yIn past the slide height", { yIn: 7.6 }],
    ["widthIn past the slide width", { widthIn: 14 }],
    ["zero widthIn", { widthIn: 0 }],
    ["heightIn past the slide height", { heightIn: 8 }],
    ["non-finite xIn", { xIn: Number.POSITIVE_INFINITY }],
    ["NaN yIn", { yIn: Number.NaN }],
    ["fontSizePt below 6", { fontSizePt: 5 }],
    ["fontSizePt above 96", { fontSizePt: 97 }],
    ["icon x out of bounds", { iconXIn: 20 }],
    ["icon height out of bounds", { iconHeightIn: 9 }],
  ])("rejects an out-of-bounds page number: %s", (_label, patch) => {
    expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, ...patch } }).success).toBe(false);
  });

  it.each([
    ["page number running off the right edge", { xIn: 13, widthIn: 1 }],
    ["page number running off the bottom edge", { yIn: 7, heightIn: 1 }],
    ["icon running off the right edge", { iconXIn: 13, iconWidthIn: 1 }],
    ["icon running off the bottom edge", { iconYIn: 7, iconHeightIn: 1 }],
  ])("rejects boxes that individually fit but extend past the slide: %s", (_label, patch) => {
    expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, ...patch } }).success).toBe(false);
  });

  it("accepts boxes that end exactly on the slide edge", () => {
    expect(
      chapterThemeSettingsSchema.safeParse({
        pageNumber: { ...pageNumber, xIn: 12.333, widthIn: 1, yIn: 7, heightIn: 0.5, iconXIn: 13, iconWidthIn: 0.333, iconYIn: 7, iconHeightIn: 0.5 },
      }).success,
    ).toBe(true);
  });

  it.each(["iconXIn", "iconYIn", "iconWidthIn", "iconHeightIn"])(
    "requires %s whenever iconAssetId is set",
    (field) => {
      expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, [field]: null } }).success).toBe(false);
    },
  );

  it("allows null icon geometry when there is no icon", () => {
    expect(
      chapterThemeSettingsSchema.safeParse({
        pageNumber: { ...pageNumber, iconAssetId: null, iconXIn: null, iconYIn: null, iconWidthIn: null, iconHeightIn: null },
      }).success,
    ).toBe(true);
  });

  it("rejects a layout override that maps a layout to itself", () => {
    expect(chapterThemeSettingsSchema.safeParse({ layoutOverrides: { [UUID_A]: UUID_A } }).success).toBe(false);
  });

  it("rejects bad enum values", () => {
    expect(chapterThemeSettingsSchema.safeParse({ chromeMode: "FANCY" }).success).toBe(false);
    expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, align: "justify" } }).success).toBe(false);
    expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, minDigits: 4 } }).success).toBe(false);
  });

  it("rejects unknown keys at the top level and inside pageNumber", () => {
    expect(chapterThemeSettingsSchema.safeParse({ chromeMode: "LEGACY", extra: 1 }).success).toBe(false);
    expect(chapterThemeSettingsSchema.safeParse({ pageNumber: { ...pageNumber, extra: 1 } }).success).toBe(false);
  });

  it("rejects non-uuid layout override keys and values", () => {
    expect(chapterThemeSettingsSchema.safeParse({ layoutOverrides: { "not-a-uuid": UUID_B } }).success).toBe(false);
    expect(chapterThemeSettingsSchema.safeParse({ layoutOverrides: { [UUID_A]: "nope" } }).success).toBe(false);
  });

  it("caps layoutOverrides and replaceBackgroundAssetIds at 50 entries", () => {
    const overrides = (n: number) =>
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [
          `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          UUID_B,
        ]),
      );
    expect(chapterThemeSettingsSchema.safeParse({ layoutOverrides: overrides(50) }).success).toBe(true);
    expect(chapterThemeSettingsSchema.safeParse({ layoutOverrides: overrides(51) }).success).toBe(false);
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `asset-${i}`);
    expect(chapterThemeSettingsSchema.safeParse({ replaceBackgroundAssetIds: ids(50) }).success).toBe(true);
    expect(chapterThemeSettingsSchema.safeParse({ replaceBackgroundAssetIds: ids(51) }).success).toBe(false);
  });

  it("rejects an empty font family and an empty asset id", () => {
    expect(chapterThemeSettingsSchema.safeParse({ fontFamily: "" }).success).toBe(false);
    expect(chapterThemeSettingsSchema.safeParse({ replaceBackgroundAssetIds: [""] }).success).toBe(false);
  });
});

describe("parseThemeSettings", () => {
  it.each([null, undefined])("returns the defaults silently for %s", (raw) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseThemeSettings(raw)).toEqual(DEFAULT_THEME_SETTINGS);
    expect(warn).not.toHaveBeenCalled();
  });

  it("merges defaults with valid stored values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseThemeSettings({ chromeMode: "BASE_LAYOUT", fontFamily: "Arial" })).toEqual({
      ...DEFAULT_THEME_SETTINGS,
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns fresh containers on every call", () => {
    const a = parseThemeSettings(null);
    a.replaceBackgroundAssetIds.push("x");
    expect(parseThemeSettings(null).replaceBackgroundAssetIds).toEqual([]);
  });

  it("falls back to defaults and warns for a non-object", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseThemeSettings("BASE_LAYOUT")).toEqual(DEFAULT_THEME_SETTINGS);
    expect(parseThemeSettings([1, 2])).toEqual(DEFAULT_THEME_SETTINGS);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("keeps the valid keys, defaults the invalid ones and warns once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const parsed = parseThemeSettings({
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
      pageNumber: { ...pageNumber, color: "red" },
      layoutOverrides: { [UUID_A]: UUID_B },
      replaceBackgroundAssetIds: 7,
      mystery: true,
    });
    expect(parsed).toEqual({
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
      pageNumber: null,
      replaceBackgroundAssetIds: [],
      layoutOverrides: { [UUID_A]: UUID_B },
      photoShape: null,
      keepOutZones: [],
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("photoShape and keepOutZones", () => {
  const zone = { xIn: 0.2, yIn: 0.1, widthIn: 4.5, heightIn: 1.2 };

  it("default to null and an empty list (fresh containers every time)", () => {
    const a = defaultThemeSettings();
    expect(a.photoShape).toBeNull();
    expect(a.keepOutZones).toEqual([]);
    a.keepOutZones.push(zone);
    expect(defaultThemeSettings().keepOutZones).toEqual([]);
    expect(DEFAULT_THEME_SETTINGS.keepOutZones).toEqual([]);
    expect(Object.isFrozen(DEFAULT_THEME_SETTINGS.keepOutZones)).toBe(true);
    expect(chapterThemeSettingsSchema.parse({}).keepOutZones).toEqual([]);
  });

  it("accepts 'rect' and null, and rejects any other shape", () => {
    expect(chapterThemeSettingsSchema.parse({ photoShape: "rect" }).photoShape).toBe("rect");
    expect(chapterThemeSettingsSchema.parse({ photoShape: null }).photoShape).toBeNull();
    for (const bad of ["circle", "RECT", "", 1, true]) {
      expect(chapterThemeSettingsSchema.safeParse({ photoShape: bad }).success).toBe(false);
    }
  });

  it("accepts zones inside the slide and round-trips them", () => {
    const edge = { xIn: 13.333 - 1, yIn: 7.5 - 1, widthIn: 1, heightIn: 1 };
    const parsed = chapterThemeSettingsSchema.parse({ keepOutZones: [zone, edge] });
    expect(parsed.keepOutZones).toEqual([zone, edge]);
  });

  it("rejects zones that are not positive or leave the slide", () => {
    const bad = [
      { ...zone, widthIn: 0 },
      { ...zone, heightIn: -1 },
      { ...zone, xIn: -0.1 },
      { ...zone, yIn: -0.1 },
      { ...zone, xIn: 12, widthIn: 2 },
      { ...zone, yIn: 7, heightIn: 1 },
      { ...zone, widthIn: Number.NaN },
      { ...zone, widthIn: Number.POSITIVE_INFINITY },
      { ...zone, xIn: "1" },
      { ...zone, extra: 1 },
      { xIn: 0, yIn: 0, widthIn: 1 },
    ];
    for (const value of bad) {
      expect(chapterThemeSettingsSchema.safeParse({ keepOutZones: [value] }).success).toBe(false);
    }
  });

  it("allows at most 10 zones", () => {
    expect(chapterThemeSettingsSchema.safeParse({ keepOutZones: Array.from({ length: 10 }, () => zone) }).success).toBe(true);
    expect(chapterThemeSettingsSchema.safeParse({ keepOutZones: Array.from({ length: 11 }, () => zone) }).success).toBe(false);
  });

  it("parseThemeSettings keeps valid new keys and drops only an invalid one", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseThemeSettings({ chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [zone] })).toEqual({
      ...DEFAULT_THEME_SETTINGS,
      chromeMode: "BASE_LAYOUT",
      photoShape: "rect",
      keepOutZones: [zone],
    });
    expect(
      parseThemeSettings({ chromeMode: "BASE_LAYOUT", photoShape: "circle", keepOutZones: [zone] }),
    ).toEqual({ ...DEFAULT_THEME_SETTINGS, chromeMode: "BASE_LAYOUT", keepOutZones: [zone] });
    expect(
      parseThemeSettings({ chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: [{ ...zone, widthIn: 0 }] }),
    ).toEqual({ ...DEFAULT_THEME_SETTINGS, chromeMode: "BASE_LAYOUT", photoShape: "rect" });
  });

  it("a settings object stored before these keys existed parses to the defaults for them", () => {
    const parsed = parseThemeSettings({ chromeMode: "BASE_LAYOUT", fontFamily: "Arial" });
    expect(parsed.photoShape).toBeNull();
    expect(parsed.keepOutZones).toEqual([]);
  });
});
