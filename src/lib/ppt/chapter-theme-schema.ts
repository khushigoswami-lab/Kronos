/**
 * Body schema of PUT /api/chapters/:chapterId/theme, shared with the theme preset
 * routes (a preset's `brand` has exactly this shape).
 */
import { z } from "zod";
import { chapterThemeSettingsSchema } from "./chapter-theme-settings";

export const chapterThemeLogoEntrySchema = z.object({
  assetId: z.string(),
  xIn: z.number().finite().min(0).max(13.333),
  yIn: z.number().finite().min(0).max(7.5),
  widthIn: z.number().finite().min(0.1).max(13),
  opacity: z.number().finite().min(0).max(1).nullable(),
});

export const chapterThemeBodySchema = z.object({
  logoAssetId: z.string().nullable().optional(),
  logoXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  logoYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  logoWidthIn: z.number().finite().min(0.1).max(13).nullable().optional(),
  logoOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  logo2AssetId: z.string().nullable().optional(),
  logo2XIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  logo2YIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  logo2WidthIn: z.number().finite().min(0.1).max(13).nullable().optional(),
  logo2Opacity: z.number().finite().min(0).max(1).nullable().optional(),
  logos: z.array(chapterThemeLogoEntrySchema).optional(),
  headerAssetId: z.string().nullable().optional(),
  headerHeightIn: z.number().finite().min(0.05).max(4).nullable().optional(),
  headerEnabled: z.boolean().optional(),
  headerOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  footerAssetId: z.string().nullable().optional(),
  footerHeightIn: z.number().finite().min(0.05).max(4).nullable().optional(),
  footerEnabled: z.boolean().optional(),
  footerOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  bgAssetId: z.string().nullable().optional(),
  bgFit: z.enum(["cover", "contain", "fill"]).nullable().optional(),
  bgEnabled: z.boolean().optional(),
  bgOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  gradientEnabled: z.boolean().optional(),
  gradientColor: z.string().max(9).nullable().optional(),
  gradientOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  gradientDir: z.enum(["to_bottom", "to_top", "to_right", "to_left"]).nullable().optional(),
  chapterNameEnabled: z.boolean().optional(),
  chapterName: z.string().max(200).nullable().optional(),
  chapterNameXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  chapterNameYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  chapterNameSizePt: z.number().finite().min(6).max(72).nullable().optional(),
  chapterNameColor: z.string().max(9).nullable().optional(),
  accentLineEnabled: z.boolean().optional(),
  accentLineColor: z.string().max(9).nullable().optional(),
  accentLineThickIn: z.number().finite().min(0.01).max(0.5).nullable().optional(),
  colorPrimary: z.string().max(9).nullable().optional(),
  colorSecondary: z.string().max(9).nullable().optional(),
  colorAccent: z.string().max(9).nullable().optional(),
  colorText: z.string().max(9).nullable().optional(),
  colorBackground: z.string().max(9).nullable().optional(),
  timerEnabled: z.boolean().optional(),
  timerSeconds: z.number().int().min(1).max(600).nullable().optional(),
  timerXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  timerYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  timerSizeIn: z.number().finite().min(0.1).max(6).nullable().optional(),
  timerBgColor: z.string().max(9).nullable().optional(),
  timerTextColor: z.string().max(9).nullable().optional(),
  timerBorderRadius: z.number().finite().min(0).max(1).nullable().optional(),
  timerShape: z.enum(["rect", "circle", "rounded", "snip-top-left"]).nullable().optional(),
  timerDirection: z.enum(["down", "up"]).nullable().optional(),
  timerFontFamily: z.string().max(64).nullable().optional(),
  headerText: z.string().max(500).nullable().optional(),
  headerTextColor: z.string().max(9).nullable().optional(),
  headerTextSize: z.number().finite().min(6).max(72).nullable().optional(),
  headerTextBold: z.boolean().optional(),
  headerTextItalic: z.boolean().optional(),
  headerTextXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  headerTextYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  footerText: z.string().max(500).nullable().optional(),
  footerTextColor: z.string().max(9).nullable().optional(),
  footerTextSize: z.number().finite().min(6).max(72).nullable().optional(),
  footerTextBold: z.boolean().optional(),
  footerTextItalic: z.boolean().optional(),
  footerTextXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  footerTextYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  // `null` is what GET returns for a row that predates the settings column; the editor PUTs that row
  // back unchanged, so it must validate. The route treats null exactly like "omitted" (no write).
  // When an object is sent it REPLACES the stored settings wholesale (omitted keys fall back to the
  // defaults), unlike the partial-merge semantics of every other field.
  settings: chapterThemeSettingsSchema.nullable().optional(),
});

export type ChapterThemeLogoEntry = z.infer<typeof chapterThemeLogoEntrySchema>;
export type ChapterThemeBrand = z.infer<typeof chapterThemeBodySchema>;
