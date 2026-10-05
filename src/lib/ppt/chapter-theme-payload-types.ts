/**
 * The `chapter_theme` key of the generation payload sent to the ppt-service.
 * LEGACY is exactly `{ id, name, chromeMode: 'LEGACY' }`; every other key is
 * present only when `chromeMode === 'BASE_LAYOUT'`. Every asset id referenced
 * here must be resolvable through the payload's `asset_lookup`.
 */
import type { ChromeMode } from "./chapter-theme-settings";

/**
 * Note: the countdown-video route uses a different vocabulary
 * ('rectangle' | 'circle' | 'rounded' | 'none') for the Python `timer_shape`.
 * The timer packet maps payload shapes to it explicitly ('rect' -> 'rectangle');
 * 'snip-top-left' has no countdown-video equivalent and is carried by the payload only.
 */
export type ChapterThemePayloadTimerShape = "rect" | "rounded" | "circle" | "snip-top-left";

export interface ChapterThemePayload {
  /** Preset id, 'chapter-theme' (the row, no preset) or 'none'. */
  id: string;
  name: string;
  chromeMode: ChromeMode;
  // Keys below are present only when chromeMode === 'BASE_LAYOUT'.
  background?: { assetId: string; fit: "stretch" | "cover" } | null;
  /** Full width, top edge. */
  header?: { assetId: string; heightIn: number; opacity: number } | null;
  /** Full width, bottom edge. */
  footer?: { assetId: string; heightIn: number; opacity: number } | null;
  logos?: Array<{ assetId: string; xIn: number; yIn: number; widthIn: number; opacity: number }>;
  palette?: {
    primary: string | null;
    text: string | null;
    muted: string | null;
    accent: string | null;
    background: string | null;
  };
  fontFamily?: string | null;
  /** 'rect' = every person photo (and its missing-photo placeholder) is a plain rectangle; null = as each layout says. */
  photoShape?: "rect" | null;
  /** Areas (inches on the 13.333 x 7.5 slide) that slide text is kept clear of. */
  keepOutZones?: Array<{ xIn: number; yIn: number; widthIn: number; heightIn: number }>;
  pageNumber?: {
    xIn: number;
    yIn: number;
    widthIn: number;
    heightIn: number;
    fontSizePt: number;
    color: string;
    bold: boolean;
    align: "left" | "center" | "right";
    minDigits: number;
    icon: { assetId: string; xIn: number; yIn: number; widthIn: number; heightIn: number } | null;
  } | null;
  timer?: {
    bgColor: string | null;
    textColor: string | null;
    shape: ChapterThemePayloadTimerShape | null;
    fontFamily: string | null;
  } | null;
}
