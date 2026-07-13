import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "@/lib/ppt/master-layout";

/** Converts a Konva node's absolute stage pixel coordinate back to slide
 * inches. Stage coordinates include the slide's own origin offset (from
 * zoom/pan), so that offset must be subtracted before dividing by the
 * px-per-inch scale — a node's raw `.x()`/`.y()` is NOT slide-relative. */
export function pxToIn(px: number, originPx: number, pxPerInch: number): number {
  return (px - originPx) / pxPerInch;
}

/** Keeps an element's top-left corner inside the slide bounds, accounting
 * for its own width/height so it never drags fully off-canvas. */
export function clampToSlide(x: number, y: number, w: number, h: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(SLIDE_W_INCHES - w, x)),
    y: Math.max(0, Math.min(SLIDE_H_INCHES - h, y)),
  };
}

/** Mirrors the height math mergeChapterThemeIntoDocument uses server-side —
 * only widthIn is persisted for a logo; height always derives from the
 * asset's real pixel aspect ratio at render time. */
export function computeLogoHeightIn(
  widthIn: number,
  dims?: { width: number; height: number },
): number {
  if (!dims || dims.width <= 0) return widthIn;
  return widthIn * (dims.height / dims.width);
}

const BAND_HEIGHT_MIN_IN = 0.1;
const BAND_HEIGHT_MAX_IN = 3.5;

/** Matches the resize bounds the old ThemeTab side-panel drag handle used. */
export function clampBandHeightIn(heightIn: number): number {
  return Math.max(BAND_HEIGHT_MIN_IN, Math.min(BAND_HEIGHT_MAX_IN, heightIn));
}

const TIMER_SIZE_MIN_IN = 0.3;
const TIMER_SIZE_MAX_IN = 3.0;

/** Matches the Timer "Size" slider's existing 30-300 (÷100 inches) range. */
export function clampTimerSizeIn(sizeIn: number): number {
  return Math.max(TIMER_SIZE_MIN_IN, Math.min(TIMER_SIZE_MAX_IN, sizeIn));
}
