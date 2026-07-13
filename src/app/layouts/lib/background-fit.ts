export interface FitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Computes the placement rect (in the same units as slideW/slideH — inches
 * on both the canvas and the Python export) for a background image under
 * a given CSS-object-fit-style mode. Mirrors CSS `object-fit` semantics:
 *  - "fill": stretch to exactly slideW x slideH (ignores aspect ratio)
 *  - "cover": scale to fill both dimensions, cropping the overflow, centered
 *  - "contain": scale to fit within both dimensions, letterboxing, centered
 * Falls back to "fill" behavior when image dimensions are unknown or zero,
 * since there's no aspect ratio to compute against. */
export function computeBackgroundFitRect(
  fit: "fill" | "cover" | "contain",
  slideW: number,
  slideH: number,
  imgW: number,
  imgH: number,
): FitRect {
  if (fit === "fill" || imgW <= 0 || imgH <= 0) {
    return { x: 0, y: 0, w: slideW, h: slideH };
  }

  const slideAspect = slideW / slideH;
  const imgAspect = imgW / imgH;

  if (fit === "cover") {
    if (imgAspect > slideAspect) {
      // Image is wider than the slide — fill height, overflow width, center horizontally.
      const h = slideH;
      const w = h * imgAspect;
      return { x: (slideW - w) / 2, y: 0, w, h };
    }
    // Image is taller than the slide — fill width, overflow height, center vertically.
    const w = slideW;
    const h = w / imgAspect;
    return { x: 0, y: (slideH - h) / 2, w, h };
  }

  // contain
  if (imgAspect > slideAspect) {
    // Image is wider — fit width, letterbox height, center vertically.
    const w = slideW;
    const h = w / imgAspect;
    return { x: 0, y: (slideH - h) / 2, w, h };
  }
  // Image is taller — fit height, letterbox width, center horizontally.
  const h = slideH;
  const w = h * imgAspect;
  return { x: (slideW - w) / 2, y: 0, w, h };
}
