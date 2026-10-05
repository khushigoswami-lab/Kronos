import { describe, expect, it } from "vitest";
import { chapterThemeBodySchema, type ChapterThemeBrand } from "../chapter-theme-schema";
import { DEFAULT_THEME_SETTINGS } from "../chapter-theme-settings";

describe("chapterThemeBodySchema", () => {
  it("accepts an empty partial body", () => {
    expect(chapterThemeBodySchema.parse({})).toEqual({});
  });

  it("keeps the PUT /theme field validation unchanged", () => {
    expect(chapterThemeBodySchema.safeParse({ logoXIn: 14 }).success).toBe(false);
    expect(chapterThemeBodySchema.safeParse({ timerSeconds: 0 }).success).toBe(false);
    expect(chapterThemeBodySchema.safeParse({ bgFit: "stretch" }).success).toBe(false);
    expect(chapterThemeBodySchema.safeParse({ colorPrimary: "#3B48AE" }).success).toBe(true);
    expect(
      chapterThemeBodySchema.safeParse({
        logos: [{ assetId: "a", xIn: 0.5, yIn: 6, widthIn: 1.5, opacity: null }],
      }).success,
    ).toBe(true);
  });

  it.each(["rect", "circle", "rounded", "snip-top-left"])("accepts timerShape %s", (timerShape) => {
    expect(chapterThemeBodySchema.safeParse({ timerShape }).success).toBe(true);
  });

  it("accepts a null timerShape and rejects unknown shapes", () => {
    expect(chapterThemeBodySchema.safeParse({ timerShape: null }).success).toBe(true);
    expect(chapterThemeBodySchema.safeParse({ timerShape: "triangle" }).success).toBe(false);
  });

  it("validates settings and fills their defaults", () => {
    const parsed: ChapterThemeBrand = chapterThemeBodySchema.parse({ settings: { chromeMode: "BASE_LAYOUT" } });
    expect(parsed.settings).toEqual({ ...DEFAULT_THEME_SETTINGS, chromeMode: "BASE_LAYOUT" });
    expect(chapterThemeBodySchema.safeParse({ settings: { chromeMode: "FANCY" } }).success).toBe(false);
    expect(chapterThemeBodySchema.safeParse({ settings: { nope: true } }).success).toBe(false);
  });

  it("tolerates settings: null, as returned by GET for a row that was never migrated", () => {
    const parsed = chapterThemeBodySchema.safeParse({
      colorPrimary: "#fff",
      settings: null,
      id: "x",
      chapterId: "c",
      updatedAt: "2026",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.settings).toBeNull();
  });
});
