"use client";

/**
 * PhotoPositioner
 *
 * In-card drag-to-pan control for the member-photo MediaPreviewCard. Renders
 * a true pill (rounded-full + 3.8/4.5 aspect) matching the PPT roundRect
 * adj=50000 shape, and lets the member position the photo so the exact crop
 * they see in the form is the crop the PPT renders.
 *
 * Zoom was removed (2026-07-06): members found the slider/pinch/wheel
 * controls fiddly, so this component now only pans at a fixed 1x — the
 * image always renders at cover-size, no scale control. The underlying
 * MemberProfile.photoCropZoom column and PhotoPillView's read-only renderer
 * are untouched, so any already-approved photo with a historical zoom still
 * renders correctly wherever it's read (PPT, the "Current" pane here) —
 * this component simply no longer offers a way to set a new one.
 *
 * Default crop coords (NULL on both) render identically to the previous
 * `object-cover` behaviour: image fills the frame, centered.
 *
 * Drag math (the load-bearing part):
 *   - Image is rendered at "cover" size (no zoom multiplier). Centered on
 *     (cropX, cropY) of the source — meaning that source point lines up
 *     with the frame center.
 *   - On pointer drag, dx pixels translate to dx/displayedW source-image
 *     fractions; cropX moves the OPPOSITE direction (drag-right reveals more
 *     of the LEFT of the source, which means the centered point shifts left).
 *   - Crop coords are clamped so the image always covers the frame:
 *       cropX in [visible_w/2, 1 - visible_w/2]
 *     where visible_w is the source-fraction visible (depends on aspects).
 *
 * Accessibility:
 *   - Frame is role="img" + aria-label; tabIndex=0 for keyboard pan.
 *   - Arrow keys nudge by 5%.
 *
 * No new dependencies; lucide-react RotateCcw + ImagePlus only.
 */

import { useCallback, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";
import { computePillImageStyle } from "./PhotoPillView";

export interface PhotoPositionerProps {
  /** Source image URL ("" or empty = render the Add-photo affordance). */
  url: string;
  /** Source-image X fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropX: number | null;
  /** Source-image Y fraction (0..1) at the frame center. NULL = 0.5 default. */
  cropY: number | null;
  /** Fired when the user drags / resets. Pass back to form state. */
  onChange: (crop: { x: number; y: number }) => void;
  /** Fired when the empty-frame "Add photo" affordance is clicked. */
  onUploadClick?: () => void;
  /** Optional accessible label (e.g. "Member photo"). */
  label?: string;
  /** Image alt text. Defaults to label or "Member photo preview". */
  alt?: string;
  /**
   * Optional content rendered INSIDE the pill frame (above the image,
   * below pointer-events). Use this for badges or controls that need to
   * be positioned relative to the visible pill — e.g. `top-3 left-1/2
   * -translate-x-1/2` puts something at the visual top-center of the
   * ellipse, which doesn't work from the parent wrapper because the
   * wrapper also contains the reset button beneath the pill.
   */
  pillOverlay?: React.ReactNode;
}

const DEFAULT_X = 0.5;
const DEFAULT_Y = 0.5;
// Positioning is always at this fixed scale — no zoom control.
const FIXED_ZOOM = 1;
const KEY_PAN_STEP = 0.05;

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
 * the fixed 1x scale. The image is laid out at "cover" — the smaller of
 * frameW/imgW and frameH/imgH wins so the frame is fully covered.
 *
 * Returns { visibleW, visibleH } in 0..1 source-fraction units.
 */
export function computeVisibleFractions(
  srcAspect: number,
): { visibleW: number; visibleH: number } {
  const targetAspect = FRAME_ASPECT_W / FRAME_ASPECT_H;
  if (srcAspect >= targetAspect) {
    // Source is wider than frame → frame fills source height entirely.
    const visibleH = 1;
    const visibleW = (visibleH * targetAspect) / srcAspect;
    return { visibleW, visibleH };
  }
  // Source is taller than frame → frame fills source width entirely.
  const visibleW = 1;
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
  onChange,
  onUploadClick,
  label,
  alt,
  pillOverlay,
}: PhotoPositionerProps) {
  // Resolve nullable props to defaults for rendering math.
  const x = cropX ?? DEFAULT_X;
  const y = cropY ?? DEFAULT_Y;

  // Image natural dimensions (set after <img onLoad>). Source aspect drives
  // both the rendered transform AND the visible-fraction math used for clamps.
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const srcAspect = imgDims ? imgDims.w / imgDims.h : 1;

  const frameRef = useRef<HTMLDivElement | null>(null);
  // Drag state lives in a ref so onPointerMove always sees the latest values
  // (event handlers attached via React close over render-time state).
  const dragRef = useRef<DragState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  // Whether the user has touched the photo positioner in this session. Drives
  // the one-time "Drag to reposition" hint.
  const [hasInteracted, setHasInteracted] = useState(false);

  // ── Image transform: cover-size, translated so (x, y) of source maps to
  // the frame center. Shared with PhotoPillView via computePillImageStyle so
  // the editable Proposed pane and the read-only Current pane render the
  // same crop — drift between them defeats the whole Current/Proposed view.
  const imageStyle = computePillImageStyle({
    imgDims,
    cropX: x,
    cropY: y,
    cropZoom: FIXED_ZOOM,
  });

  // ── Pointer handlers ───────────────────────────────────────────────────
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!url) return;
      const frame = frameRef.current;
      if (!frame) return;
      try {
        frame.setPointerCapture(e.pointerId);
      } catch {
        /* jsdom or unsupported pointerId — non-fatal */
      }
      setHasInteracted(true);

      if (!imgDims) return;
      const rect = frame.getBoundingClientRect();
      const { visibleW, visibleH } = computeVisibleFractions(srcAspect);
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
    [url, imgDims, srcAspect, x, y],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const dxFrac = (dx / drag.frameWidthPx) * drag.visibleW;
      const dyFrac = (dy / drag.frameHeightPx) * drag.visibleH;
      // Drag right reveals more of the LEFT of the source → cropX moves left.
      const newX = drag.startCropX - dxFrac;
      const newY = drag.startCropY - dyFrac;
      const clamped = clampCrop(newX, newY, drag.visibleW, drag.visibleH);
      onChange({ x: clamped.x, y: clamped.y });
    },
    [onChange],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      try {
        frameRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* non-fatal */
      }
      const drag = dragRef.current;
      if (drag && drag.pointerId === e.pointerId) {
        dragRef.current = null;
        setIsDragging(false);
      }
    },
    [],
  );

  // ── Reset ─────────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    setHasInteracted(true);
    onChange({ x: DEFAULT_X, y: DEFAULT_Y });
  }, [onChange]);

  // ── Keyboard pan ───────────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!url) return;
      let dx = 0;
      let dy = 0;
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
        default:
          return;
      }
      e.preventDefault();
      setHasInteracted(true);
      const { visibleW, visibleH } = computeVisibleFractions(srcAspect);
      const clamped = clampCrop(x + dx, y + dy, visibleW, visibleH);
      onChange({ x: clamped.x, y: clamped.y });
    },
    [url, x, y, srcAspect, onChange],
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
    ? `${label}. Drag to position; arrow keys to nudge.`
    : "Member photo positioner. Drag to position; arrow keys to nudge.";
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
        {/* Caller-supplied overlay rendered inside the pill frame so absolute
            positioning (e.g. top-3 / bottom-3) is relative to the visible
            ellipse, not the outer wrapper. */}
        {pillOverlay}
      </div>

      {url && (
        <>
          <div className="flex items-center justify-end px-1">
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
          {/* One-time hint: visible until the user pans. The aria-label on
              the frame already announces this, but a visible cue helps
              sighted users find drag-to-reposition. */}
          {!hasInteracted && (
            <p
              data-testid="photo-positioner-hint"
              className="text-[11px] text-muted-foreground/80 px-1 transition-opacity"
            >
              Drag to reposition
            </p>
          )}
        </>
      )}
    </div>
  );
}
