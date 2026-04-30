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

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";
import { computePillImageStyle } from "./PhotoPillView";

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
  /**
   * Optional content rendered INSIDE the pill frame (above the image,
   * below pointer-events). Use this for badges or controls that need to
   * be positioned relative to the visible pill — e.g. `top-3 left-1/2
   * -translate-x-1/2` puts something at the visual top-center of the
   * ellipse, which doesn't work from the parent wrapper because the
   * wrapper also contains the slider beneath the pill.
   */
  pillOverlay?: React.ReactNode;
}

const DEFAULT_X = 0.5;
const DEFAULT_Y = 0.5;
const DEFAULT_ZOOM = 1;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const KEY_PAN_STEP = 0.05;
const KEY_ZOOM_STEP = 0.1;
// Wheel sensitivity. Tuned so a typical trackpad notch (~deltaY 30-100) gives
// a perceptible but non-jumpy zoom step.
const WHEEL_ZOOM_SPEED = 0.0025;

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

/** Two-finger pinch state. Distance between fingers vs the zoom at that
 *  moment lets us derive a target zoom on each move event. */
interface PinchState {
  startDistance: number;
  startZoom: number;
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
  pillOverlay,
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
  // Active pointer positions, keyed by pointerId — needed to compute pinch
  // distance when a second finger touches the frame.
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<PinchState | null>(null);
  // Whether the user has touched the photo positioner in this session. Drives
  // the one-time "Drag · scroll to zoom" hint.
  const [hasInteracted, setHasInteracted] = useState(false);
  // Latest zoom + crop kept in a ref so the long-lived pinch-move handler
  // can read fresh values without re-binding every render. Synced via effect
  // (assignment during render trips the react-hooks rules).
  const stateRef = useRef({ x, y, z, srcAspect, url });
  useEffect(() => {
    stateRef.current = { x, y, z, srcAspect, url };
  });

  // ── Image transform: cover-size × zoom, translated so (x, y) of source maps
  // to the frame center. Shared with PhotoPillView via computePillImageStyle
  // so the editable Proposed pane and the read-only Current pane render the
  // same crop — drift between them defeats the whole Current/Proposed view.
  const imageStyle = computePillImageStyle({
    imgDims,
    cropX: x,
    cropY: y,
    cropZoom: z,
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
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      setHasInteracted(true);

      // Two pointers down → switch from drag to pinch.
      if (pointersRef.current.size === 2) {
        const pts = Array.from(pointersRef.current.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        pinchRef.current = {
          startDistance: Math.hypot(dx, dy) || 1,
          startZoom: z,
        };
        // Cancel any in-flight single-pointer drag so the photo doesn't lurch.
        dragRef.current = null;
        setIsDragging(false);
        return;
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
      // Always update the cached position so pinch distance stays current.
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Pinch wins over drag while two pointers are down.
      const pinch = pinchRef.current;
      if (pinch && pointersRef.current.size === 2) {
        const pts = Array.from(pointersRef.current.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        const dist = Math.hypot(dx, dy) || 1;
        const newZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, pinch.startZoom * (dist / pinch.startDistance)),
        );
        const { visibleW, visibleH } = computeVisibleFractions(
          stateRef.current.srcAspect,
          newZoom,
        );
        const clamped = clampCrop(
          stateRef.current.x,
          stateRef.current.y,
          visibleW,
          visibleH,
        );
        onChange({ x: clamped.x, y: clamped.y, zoom: newZoom });
        return;
      }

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
      onChange({ x: clamped.x, y: clamped.y, zoom: z });
    },
    [onChange, z],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(e.pointerId);
      try {
        frameRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* non-fatal */
      }
      // End pinch when we drop below 2 pointers.
      if (pointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      const drag = dragRef.current;
      if (drag && drag.pointerId === e.pointerId) {
        dragRef.current = null;
        setIsDragging(false);
      }
    },
    [],
  );

  // ── Wheel zoom ─────────────────────────────────────────────────────────
  // React's onWheel is registered as passive, so e.preventDefault() inside
  // a synthetic handler is a no-op and the page would scroll. Attach the
  // listener directly to the DOM node with passive: false so we can block
  // page scroll while zooming the photo.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (e: WheelEvent) => {
      const { url: u, srcAspect: a, x: cx, y: cy, z: cz } = stateRef.current;
      if (!u) return;
      e.preventDefault();
      setHasInteracted(true);
      // Negative deltaY → scroll up → zoom in.
      const dz = -e.deltaY * WHEEL_ZOOM_SPEED;
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cz + dz));
      const { visibleW, visibleH } = computeVisibleFractions(a, newZoom);
      const clamped = clampCrop(cx, cy, visibleW, visibleH);
      onChange({ x: clamped.x, y: clamped.y, zoom: newZoom });
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [onChange]);

  // ── Zoom slider ───────────────────────────────────────────────────────
  const handleZoomChange = useCallback(
    (newZoom: number) => {
      setHasInteracted(true);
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
    setHasInteracted(true);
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
        {/* Caller-supplied overlay rendered inside the pill frame so absolute
            positioning (e.g. top-3 / bottom-3) is relative to the visible
            ellipse, not the outer wrapper that also contains the slider. */}
        {pillOverlay}
      </div>

      {url && (
        <>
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
          {/* One-time hint: visible until the user pans / wheels / pinches.
              The aria-label on the frame already announces these, but a
              visible cue helps sighted users find drag + wheel zoom. */}
          {!hasInteracted && (
            <p
              data-testid="photo-positioner-hint"
              className="text-[11px] text-muted-foreground/80 px-1 transition-opacity"
            >
              Drag to reposition · scroll or pinch to zoom
            </p>
          )}
        </>
      )}
    </div>
  );
}
