// Mirror of ppt-service/master_layout.py:arrange_photos_in_bbox(), in TypeScript.
// Used by the editor to render a live photo_grid slot preview matching the
// exact placement Python will produce at .pptx generation time.
//
// **Source of truth is the Python module.** When tuning the table there,
// update this mirror in lockstep. Both are unit-tested.

import type { PhotoShape, LayoutBBox } from "@/lib/ppt/master-layout";

export const REF_BODY_X = 0.5;
export const REF_BODY_Y = 1.35;
export const REF_BODY_W = 12.333;
export const REF_BODY_H = 4.96;

type PerCount = {
  pw: number;
  ph: number;
  rows: number[];
  row_xs: number[];
  row_ys: number[];
  gap_x: number;
};

export const PHOTO_GRID_LAYOUT: Record<number, PerCount> = {
  2: { pw: 3.03, ph: 3.54, rows: [2], row_xs: [2.0], row_ys: [1.66], gap_x: 3.273 },
  3: { pw: 2.2, ph: 2.8, rows: [3], row_xs: [2.0], row_ys: [2.03], gap_x: 1.367 },
  4: { pw: 1.7, ph: 2.13, rows: [4], row_xs: [1.9], row_ys: [2.36], gap_x: 0.911 },
  5: { pw: 1.43, ph: 1.78, rows: [3, 2], row_xs: [1.9, 3.9255], row_ys: [1.42, 3.9], gap_x: 2.622 },
  6: { pw: 1.43, ph: 1.78, rows: [3, 3], row_xs: [1.9, 1.9], row_ys: [1.42, 3.9], gap_x: 2.622 },
  7: { pw: 1.4, ph: 1.78, rows: [4, 3], row_xs: [1.7, 3.1225], row_ys: [1.42, 3.9], gap_x: 1.444 },
  8: { pw: 1.22, ph: 1.53, rows: [4, 4], row_xs: [1.7, 1.7], row_ys: [1.67, 3.9], gap_x: 1.684 },
  9: { pw: 1.2, ph: 1.5, rows: [5, 4], row_xs: [1.6, 2.717], row_ys: [1.7, 3.9], gap_x: 1.033 },
  10: { pw: 1.2, ph: 1.5, rows: [5, 5], row_xs: [1.6, 1.6], row_ys: [1.7, 3.9], gap_x: 1.033 },
};

export type PlacedPhoto = { x: number; y: number; w: number; h: number };

export function arrangePhotosInBbox(
  bbox: LayoutBBox,
  count: number,
  photoShape: PhotoShape = "pill",
  gap?: number,
): PlacedPhoto[] {
  if (count < 1) throw new Error(`arrangePhotosInBbox: count must be >= 1, got ${count}`);
  if (count === 1) {
    const refAspect = PHOTO_GRID_LAYOUT[2].pw / PHOTO_GRID_LAYOUT[2].ph;
    const maxW = bbox.w * 0.7;
    const maxH = bbox.h * 0.85;
    let w: number, h: number;
    if (maxW / refAspect <= maxH) {
      w = maxW;
      h = w / refAspect;
    } else {
      h = maxH;
      w = h * refAspect;
    }
    return [
      {
        x: bbox.x + (bbox.w - w) / 2,
        y: bbox.y + (bbox.h - h) / 2,
        w,
        h,
      },
    ];
  }
  if (count > 10) throw new Error(`arrangePhotosInBbox: count=${count} exceeds 10`);

  const layout = PHOTO_GRID_LAYOUT[count];
  const sx = bbox.w / REF_BODY_W;
  const sy = bbox.h / REF_BODY_H;

  const out: PlacedPhoto[] = [];
  for (let rowIdx = 0; rowIdx < layout.rows.length; rowIdx += 1) {
    const nInRow = layout.rows[rowIdx];
    const rowXAbs = layout.row_xs[rowIdx];
    const rowYAbs = layout.row_ys[rowIdx];
    const gapX = gap ?? layout.gap_x;
    const pw = layout.pw;
    const ph = layout.ph;

    for (let i = 0; i < nInRow; i += 1) {
      const xAbs = rowXAbs + i * (pw + gapX);
      const yAbs = rowYAbs;
      const xRel = (xAbs - REF_BODY_X) / REF_BODY_W;
      const yRel = (yAbs - REF_BODY_Y) / REF_BODY_H;
      let placedW = pw * sx;
      let placedH = ph * sy;
      if (photoShape === "circle") {
        const d = Math.min(placedW, placedH);
        placedW = placedH = d;
      }
      out.push({
        x: bbox.x + xRel * bbox.w,
        y: bbox.y + yRel * bbox.h,
        w: placedW,
        h: placedH,
      });
    }
  }
  return out;
}

/**
 * Calculates the maximum safe gap in actual slide inches before the photo row
 * overflows the right edge of the bounding box.
 */
export function getMaxGap(count: number, bboxW: number): number {
  if (count <= 1) return 20; // 20 inches max if only 1 photo (gap doesn't matter)
  const safeCount = Math.min(10, Math.max(2, count));
  const layout = PHOTO_GRID_LAYOUT[safeCount];
  let minMaxGapX = Infinity;
  for (let r = 0; r < layout.rows.length; r++) {
    const n = layout.rows[r];
    if (n > 1) {
      // Maximum allowed gap in the reference coordinate space
      const maxGapX = (REF_BODY_W - layout.row_xs[r] - (n * layout.pw)) / (n - 1);
      if (maxGapX < minMaxGapX) minMaxGapX = maxGapX;
    }
  }
  // Convert reference-space gap to actual slide-space inches
  return Math.max(0, minMaxGapX * (bboxW / REF_BODY_W));
}
