"use client";

/**
 * PhotoPillView
 *
 * Read-only render of a member photo inside the same pill frame the
 * PhotoPositioner uses (3.8/4.5 portrait, rounded-full). No drag, no zoom,
 * no slider — just the image positioned at the given crop coords. Used
 * directly by PhotoCurrentVsProposed to render the "Current (live)" pane,
 * and indirectly by PhotoPositioner to keep the rendering logic in lockstep.
 *
 * Why factor this out: the cover-size + crop-translate math is load-bearing.
 * If PhotoPositioner's editable view drifts from PhotoPillView's read-only
 * view, the member sees one crop in the form and a different crop in the
 * live photo, defeating the whole purpose of the two-pane comparison.
 *
 * NULL crop coords default to (0.5, 0.5, 1) — same fallback as
 * PhotoPositioner — so a legacy member with no crop coords renders
 * identically here.
 */

import { useCallback, useState } from "react";

const DEFAULT_X = 0.5;
const DEFAULT_Y = 0.5;
const DEFAULT_ZOOM = 1;

// Frame aspect: PPT photo placeholder is 3.8" x 4.5" (portrait).
const FRAME_ASPECT_W = 3.8;
const FRAME_ASPECT_H = 4.5;

export interface PhotoPillViewProps {
  /** Source image URL. Empty / null → renders the empty pill (no image). */
  url: string;
  /** Source-image X fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropX: number | null;
  /** Source-image Y fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropY: number | null;
  /** Zoom multiplier (1..5). NULL = 1.0 default. */
  cropZoom: number | null;
  /** Image alt text. Defaults to "Member photo". */
  alt?: string;
  /** Optional accessible label on the wrapper (e.g. "Current photo"). */
  ariaLabel?: string;
  /** Override the default test id (e.g. when rendered from PhotoPositioner). */
  testId?: string;
}

/** Compute the inline style for the <img> at given crop coords + zoom. */
export function computePillImageStyle(params: {
  imgDims: { w: number; h: number } | null;
  cropX: number;
  cropY: number;
  cropZoom: number;
}): React.CSSProperties {
  const { imgDims, cropX, cropY, cropZoom } = params;
  if (!imgDims) {
    // Image hasn't loaded yet — fall back to object-cover style behaviour.
    // maxWidth/maxHeight overrides Tailwind's preflight `img { max-width: 100% }`
    // which would otherwise cap the image to the frame and distort it at zoom > 1.
    return {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      maxWidth: "none",
      maxHeight: "none",
      objectFit: "cover",
    };
  }
  const srcAspect = imgDims.w / imgDims.h;
  const targetAspect = FRAME_ASPECT_W / FRAME_ASPECT_H;
  // Cover: scale source so the smaller axis fills the frame.
  let coverW: number;
  let coverH: number;
  if (srcAspect >= targetAspect) {
    coverH = 1;
    coverW = srcAspect / targetAspect;
  } else {
    coverW = 1;
    coverH = targetAspect / srcAspect;
  }
  const dispW = coverW * cropZoom;
  const dispH = coverH * cropZoom;
  // Translate so source point (cropX, cropY) lands at frame center.
  const leftFrac = 0.5 - cropX * dispW;
  const topFrac = 0.5 - cropY * dispH;
  return {
    position: "absolute",
    left: `${leftFrac * 100}%`,
    top: `${topFrac * 100}%`,
    width: `${dispW * 100}%`,
    height: `${dispH * 100}%`,
    // Tailwind v4 preflight applies `img { max-width: 100% }` which would
    // cap dispW > 100% to 100% and stretch the image. Explicitly disable
    // max-width/height so the inline width/height we computed actually wins.
    maxWidth: "none",
    maxHeight: "none",
    pointerEvents: "none",
    userSelect: "none",
  };
}

export function PhotoPillView({
  url,
  cropX,
  cropY,
  cropZoom,
  alt,
  ariaLabel,
  testId = "photo-pill-view",
}: PhotoPillViewProps) {
  const x = cropX ?? DEFAULT_X;
  const y = cropY ?? DEFAULT_Y;
  const z = cropZoom ?? DEFAULT_ZOOM;
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);

  const handleImageLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
      }
    },
    [],
  );

  const imageStyle = computePillImageStyle({
    imgDims,
    cropX: x,
    cropY: y,
    cropZoom: z,
  });

  return (
    <div
      data-testid={testId}
      role="img"
      aria-label={ariaLabel ?? alt ?? "Member photo"}
      className="relative aspect-[3.8/4.5] rounded-full bg-muted shadow-sm overflow-hidden border border-border"
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt ?? "Member photo"}
          draggable={false}
          onLoad={handleImageLoad}
          style={imageStyle}
        />
      )}
    </div>
  );
}
