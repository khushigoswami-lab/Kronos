"use client";

/**
 * PhotoPositioner
 *
 * In-card drag-to-pan + zoom control for the member-photo MediaPreviewCard.
 * Renders a true pill (rounded-full + 3.8/4.5 aspect) matching the PPT
 * roundRect adj=50000 shape, and lets the member position the photo so the
 * exact crop they see in the form is the crop the PPT renders.
 *
 * Default crop coords (NULL on all three) render identically to the previous
 * `object-cover` behaviour: image fills the frame, centered, no zoom.
 *
 * Drag math (the load-bearing part):
 *   - Image is rendered at "cover" size: scale so the smaller frame:image
 *     ratio fills, then multiply by `zoom`. Centered on (cropX, cropY) of
 *     the source — meaning that source point lines up with the frame center.
 *   - On pointer drag, dx pixels translate to dx/displayedW source-image
 *     fractions; cropX moves the OPPOSITE direction (drag-right reveals more
 *     of the LEFT of the source, which means the centered point shifts left).
 *   - Crop coords are clamped so the image always covers the frame:
 *       cropX in [visible_w/2, 1 - visible_w/2]
 *     where visible_w is the source-fraction visible (depends on aspects).
 *
 * Accessibility:
 *   - Frame is role="img" + aria-label; tabIndex=0 for keyboard pan.
 *   - Arrow keys nudge by 5%; +/- zoom by 0.1.
 *   - Slider is keyboard-native via <input type="range">.
 *
 * No new dependencies; lucide-react RotateCcw + ImagePlus only.
 */

import { useCallback, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";

export interface PhotoPositionerProps {
  /** Source image URL ("" or empty = render the Add-photo affordance). */
  url: string;
  /** Source-image X fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropX: number | null;
  /** Source-image Y fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropY: number | null;
  /** Zoom multiplier (1..5). NULL = 1.0 default. */
  cropZoom: number | null;
  /** Fired when the user drags / zooms / resets. Pass back to form state. */
  onChange: (crop: { x: number; y: number; zoom: number }) => void;
  /** Fired when the empty-frame "Add photo" affordance is clicked. */
  onUploadClick?: () => void;
  /** Optional accessible label (e.g. "Member photo"). */
  label?: string;
  /** Image alt text. Defaults to label or "Member photo preview". */
  alt?: string;
}

const DEFAULT_X = 0.5;
const DEFAULT_Y = 0.5;
const DEFAULT_ZOOM = 1;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const KEY_PAN_STEP = 0.05;
const KEY_ZOOM_STEP = 0.1;

// Frame aspect: PPT photo placeholder is 3.8" x 4.5" (portrait).
const FRAME_ASPECT_W = 3.8;
const FRAME_ASPECT_H = 4.5;

interface DragState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startCropX: number;
  startCropY: number;
  /** Cached at pointer-down so we don't re-measure on every move. */
  frameWidthPx: number;
  frameHeightPx: number;
  /** Source-fraction visible inside the frame (depends on src + frame aspect). */
  visibleW: number;
  visibleH: number;
}

/**
 * Compute the source-image fractions that are visible inside the frame at
 * the given zoom. The image is laid out at "cover" — the smaller of
 * frameW/imgW and frameH/imgH wins so the frame is fully covered. At zoom
 * z the displayed image grows by z, so the visible fraction shrinks by 1/z.
 *
 * Returns { visibleW, visibleH } in 0..1 source-fraction units.
 */
export function computeVisibleFractions(
  srcAspect: number,
  zoom: number,
): { visibleW: number; visibleH: number } {
  const z = Math.max(MIN_ZOOM, zoom);
  const targetAspect = FRAME_ASPECT_W / FRAME_ASPECT_H;
  if (srcAspect >= targetAspect) {
    // Source is wider than frame → frame fills source height entirely.
    const visibleH = 1 / z;
    const visibleW = (visibleH * targetAspect) / srcAspect;
    return { visibleW, visibleH };
  }
  // Source is taller than frame → frame fills source width entirely.
  const visibleW = 1 / z;
  const visibleH = (visibleW * srcAspect) / targetAspect;
  return { visibleW, visibleH };
}

/** Clamp cropX so the image still covers the frame (no background reveal). */
function clampCrop(
  cropX: number,
  cropY: number,
  visibleW: number,
  visibleH: number,
): { x: number; y: number } {
  const halfW = visibleW / 2;
  const halfH = visibleH / 2;
  return {
    x: Math.max(halfW, Math.min(1 - halfW, cropX)),
    y: Math.max(halfH, Math.min(1 - halfH, cropY)),
  };
}

export function PhotoPositioner({
  url,
  cropX,
  cropY,
  cropZoom,
  onChange,
  onUploadClick,
  label,
  alt,
}: PhotoPositionerProps) {
  // Resolve nullable props to defaults for rendering math.
  const x = cropX ?? DEFAULT_X;
  const y = cropY ?? DEFAULT_Y;
  const z = cropZoom ?? DEFAULT_ZOOM;

  // Image natural dimensions (set after <img onLoad>). Source aspect drives
  // both the rendered transform AND the visible-fraction math used for clamps.
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const srcAspect = imgDims ? imgDims.w / imgDims.h : 1;

  const frameRef = useRef<HTMLDivElement | null>(null);
  // Drag state lives in a ref so onPointerMove always sees the latest values
  // (event handlers attached via React close over render-time state).
  const dragRef = useRef<DragState | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // ── Image transform: cover-size × zoom, translated so (x, y) of source maps
  // to the frame center. Computed in CSS pixels using the *current frame*
  // dimensions read at render time (rect from ref). Returns inline style.
  const imageStyle = (() => {
    if (!imgDims) {
      // Fallback: object-cover style behaviour while waiting for load.
      return {
        position: "absolute" as const,
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover" as const,
      };
    }
    // Frame dimensions are 100% of the frame box. We reason in pseudo-units
    // (frameW = 1.0) and let CSS scale; transform-origin is top-left.
    // Cover: scale source so the smaller axis fills the frame.
    const targetAspect = FRAME_ASPECT_W / FRAME_ASPECT_H;
    let coverW: number; // displayed image width as multiple of frame width
    let coverH: number;
    if (srcAspect >= targetAspect) {
      // Source wider — fill height; width overflows.
      coverH = 1;
      coverW = srcAspect / targetAspect;
    } else {
      // Source taller — fill width; height overflows.
      coverW = 1;
      coverH = targetAspect / srcAspect;
    }
    const dispW = coverW * z;
    const dispH = coverH * z;
    // Translate so source point (x, y) lands at frame center (0.5, 0.5).
    // Image top-left is at (frameCenter - x*dispW, frameCenter - y*dispH).
    const leftFrac = 0.5 - x * dispW;
    const topFrac = 0.5 - y * dispH;
    return {
      position: "absolute" as const,
      left: `${leftFrac * 100}%`,
      top: `${topFrac * 100}%`,
      width: `${dispW * 100}%`,
      height: `${dispH * 100}%`,
      // Disable interpolation / drag-ghost via image-rendering + draggable=false.
      pointerEvents: "none" as const,
      userSelect: "none" as const,
    };
  })();

  // ── Pointer handlers ───────────────────────────────────────────────────
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!url) return;
      const frame = frameRef.current;
      if (!frame) return;
      // Always capture the pointer so cursor / move events stay attached to
      // this element even if the image hasn't loaded yet. The dragRef is
      // only populated when we have dimensions to do drag math against.
      try {
        frame.setPointerCapture(e.pointerId);
      } catch {
        /* jsdom or unsupported pointerId — non-fatal */
      }
      if (!imgDims) return;
      const rect = frame.getBoundingClientRect();
      const { visibleW, visibleH } = computeVisibleFractions(srcAspect, z);
      dragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCropX: x,
        startCropY: y,
        frameWidthPx: rect.width,
        frameHeightPx: rect.height,
        visibleW,
        visibleH,
      };
      setIsDragging(true);
    },
    [url, imgDims, srcAspect, z, x, y],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      // Pixel delta → source-fraction delta. Image is displayed at cover×zoom
      // so 1px on screen = 1 / (frameW × coverW × z) of the source width.
      // visibleW already = 1 / (coverW × z), so dx_frac = dx_px / frameW * visibleW.
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const dxFrac = (dx / drag.frameWidthPx) * drag.visibleW;
      const dyFrac = (dy / drag.frameHeightPx) * drag.visibleH;
      // Drag right reveals more of the LEFT of the source → cropX moves left.
      const newX = drag.startCropX - dxFrac;
      const newY = drag.startCropY - dyFrac;
      const clamped = clampCrop(newX, newY, drag.visibleW, drag.visibleH);
      onChange({ x: clamped.x, y: clamped.y, zoom: z });
    },
    [onChange, z],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      try {
        frameRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* non-fatal */
      }
      dragRef.current = null;
      setIsDragging(false);
    },
    [],
  );

  // ── Zoom slider ───────────────────────────────────────────────────────
  const handleZoomChange = useCallback(
    (newZoom: number) => {
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
      // Re-clamp current crop coords for the new zoom level.
      const { visibleW, visibleH } = computeVisibleFractions(
        srcAspect,
        clampedZoom,
      );
      const clamped = clampCrop(x, y, visibleW, visibleH);
      onChange({ x: clamped.x, y: clamped.y, zoom: clampedZoom });
    },
    [onChange, srcAspect, x, y],
  );

  // ── Reset ─────────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    onChange({ x: DEFAULT_X, y: DEFAULT_Y, zoom: DEFAULT_ZOOM });
  }, [onChange]);

  // ── Keyboard pan / zoom ───────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!url) return;
      let dx = 0;
      let dy = 0;
      let dz = 0;
      switch (e.key) {
        case "ArrowLeft":
          dx = KEY_PAN_STEP; // pan left = drag-right semantics → cropX increases
          break;
        case "ArrowRight":
          dx = -KEY_PAN_STEP;
          break;
        case "ArrowUp":
          dy = KEY_PAN_STEP;
          break;
        case "ArrowDown":
          dy = -KEY_PAN_STEP;
          break;
        case "+":
        case "=":
          dz = KEY_ZOOM_STEP;
          break;
        case "-":
        case "_":
          dz = -KEY_ZOOM_STEP;
          break;
        default:
          return;
      }
      e.preventDefault();
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + dz));
      const { visibleW, visibleH } = computeVisibleFractions(srcAspect, newZoom);
      const clamped = clampCrop(x + dx, y + dy, visibleW, visibleH);
      onChange({ x: clamped.x, y: clamped.y, zoom: newZoom });
    },
    [url, x, y, z, srcAspect, onChange],
  );

  // ── Image load → capture natural dimensions ──────────────────────────
  const handleImageLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
      }
    },
    [],
  );

  const ariaLabel = label
    ? `${label}. Drag to position; arrow keys to nudge; slider to zoom.`
    : "Member photo positioner. Drag to position; arrow keys to nudge; slider to zoom.";
  const altText = alt ?? label ?? "Member photo preview";

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={frameRef}
        data-testid="photo-positioner-frame"
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{ touchAction: "none" }}
        className={[
          "relative aspect-[3.8/4.5] rounded-full bg-muted shadow-sm overflow-hidden",
          "border border-border",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          url ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-pointer",
        ].join(" ")}
      >
        {url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              data-testid="photo-positioner-image"
              src={url}
              alt={altText}
              draggable={false}
              onLoad={handleImageLoad}
              style={imageStyle}
            />
          </>
        ) : (
          <button
            type="button"
            onClick={onUploadClick}
            className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            aria-label="Add photo"
          >
            <ImagePlus className="w-8 h-8 opacity-70" aria-hidden="true" />
            <span className="text-xs font-medium">Add photo</span>
          </button>
        )}
      </div>

      {url && (
        <div className="flex items-center gap-3 px-1">
          <span aria-hidden="true" className="text-xs text-muted-foreground">
            Zoom
          </span>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={z}
            onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
            aria-label="Zoom"
            className="flex-1 h-1.5 bg-muted rounded-full appearance-none cursor-pointer accent-primary"
          />
          <button
            type="button"
            onClick={handleReset}
            title="Reset position"
            aria-label="Reset position"
            className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
