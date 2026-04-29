"use client";

import { useEffect, useRef, useState } from "react";
import { Stage, Layer, Rect, Transformer, Line } from "react-konva";
import type Konva from "konva";
import {
  SLIDE_W_INCHES,
  SLIDE_H_INCHES,
} from "@/lib/ppt/master-layout";

// Slide is 13.333" × 7.5" (locked 16:9 widescreen). The canvas renders the
// slide surface centered in the available viewport area at a zoom that fits.
// Internal Konva coordinates are in pixels; we multiply by PX_PER_INCH to
// convert from layout-document inches when laying down elements.

const PX_PER_INCH_AT_100 = 96; // editor-internal "100% zoom" baseline
const SLIDE_W_PX = SLIDE_W_INCHES * PX_PER_INCH_AT_100; // 1280
const SLIDE_H_PX = SLIDE_H_INCHES * PX_PER_INCH_AT_100; // 720
const PADDING_PX = 80; // breathing room around the slide

// Fit zoom = scale that makes the slide fill the viewport with PADDING_PX.
function computeFitZoom(viewportW: number, viewportH: number): number {
  if (viewportW <= 0 || viewportH <= 0) return 0.5;
  const sx = (viewportW - PADDING_PX * 2) / SLIDE_W_PX;
  const sy = (viewportH - PADDING_PX * 2) / SLIDE_H_PX;
  return Math.max(0.1, Math.min(2, Math.min(sx, sy)));
}

export function EditorCanvas({ theme }: { theme: "dark" | "light" }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(0.5);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoFit, setAutoFit] = useState(true);
  // Demo placeholder rect to prove the canvas is interactive (replaced by
  // real elements once Phase A2.2 wires document-driven rendering).
  const [demoRect, setDemoRect] = useState({
    x: SLIDE_W_PX * 0.2,
    y: SLIDE_H_PX * 0.3,
    width: SLIDE_W_PX * 0.25,
    height: SLIDE_H_PX * 0.3,
  });
  const [selected, setSelected] = useState(false);
  const rectRef = useRef<Konva.Rect>(null);
  const trRef = useRef<Konva.Transformer>(null);

  // Track wrapper size.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setViewport({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setViewport({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Compute fit-zoom whenever viewport changes (only if user hasn't manually zoomed).
  useEffect(() => {
    if (autoFit && viewport.w > 0) {
      setZoom(computeFitZoom(viewport.w, viewport.h));
      setPan({ x: 0, y: 0 });
    }
  }, [viewport.w, viewport.h, autoFit]);

  // Wire transformer to selected rect.
  useEffect(() => {
    if (selected && rectRef.current && trRef.current) {
      trRef.current.nodes([rectRef.current]);
      trRef.current.getLayer()?.batchDraw();
    } else if (trRef.current) {
      trRef.current.nodes([]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [selected]);

  // cmd/ctrl + wheel = zoom (centered around cursor). Plain wheel = no-op.
  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    if (!(e.evt.ctrlKey || e.evt.metaKey)) return;
    setAutoFit(false);
    const stage = e.target.getStage();
    if (!stage) return;
    const oldZoom = zoom;
    const direction = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const newZoom = Math.max(0.1, Math.min(4, oldZoom * direction));
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    // Keep zoom anchored at cursor.
    const slideOriginX = (viewport.w - SLIDE_W_PX * oldZoom) / 2 + pan.x;
    const slideOriginY = (viewport.h - SLIDE_H_PX * oldZoom) / 2 + pan.y;
    const slideX = (pointer.x - slideOriginX) / oldZoom;
    const slideY = (pointer.y - slideOriginY) / oldZoom;
    const newSlideOriginX = pointer.x - slideX * newZoom;
    const newSlideOriginY = pointer.y - slideY * newZoom;
    const newCenterX = newSlideOriginX - (viewport.w - SLIDE_W_PX * newZoom) / 2;
    const newCenterY = newSlideOriginY - (viewport.h - SLIDE_H_PX * newZoom) / 2;
    setZoom(newZoom);
    setPan({ x: newCenterX, y: newCenterY });
  };

  // Keyboard: 0 = fit, 1 = 100%.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "0") {
        setAutoFit(true);
      } else if (e.key === "1") {
        setAutoFit(false);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const slideOrigin = {
    x: (viewport.w - SLIDE_W_PX * zoom) / 2 + pan.x,
    y: (viewport.h - SLIDE_H_PX * zoom) / 2 + pan.y,
  };

  return (
    <div
      ref={wrapperRef}
      className="editor-canvas-backdrop"
      style={{
        flex: 1,
        position: "relative",
        overflow: "hidden",
        cursor: "default",
      }}
    >
      {viewport.w > 0 && (
        <Stage
          width={viewport.w}
          height={viewport.h}
          onWheel={onWheel}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage()) setSelected(false);
          }}
        >
          <Layer>
            {/* Slide surface (always white, matches PPT) */}
            <Rect
              x={slideOrigin.x}
              y={slideOrigin.y}
              width={SLIDE_W_PX * zoom}
              height={SLIDE_H_PX * zoom}
              fill="#FFFFFF"
              stroke={theme === "dark" ? "#334155" : "#E2E8F0"}
              strokeWidth={1}
              shadowColor="rgba(0,0,0,0.4)"
              shadowBlur={20}
              shadowOpacity={0.3}
              listening={false}
            />
            {/* Demo rect (replaced when document-driven rendering ships) */}
            <Rect
              ref={rectRef}
              x={slideOrigin.x + demoRect.x * zoom}
              y={slideOrigin.y + demoRect.y * zoom}
              width={demoRect.width * zoom}
              height={demoRect.height * zoom}
              fillLinearGradientStartPoint={{ x: 0, y: 0 }}
              fillLinearGradientEndPoint={{ x: 0, y: demoRect.height * zoom }}
              fillLinearGradientColorStops={[
                0,
                theme === "dark" ? "#22C55E" : "#16A34A",
                1,
                theme === "dark" ? "#15803D" : "#166534",
              ]}
              cornerRadius={4 * zoom}
              draggable
              onClick={() => setSelected(true)}
              onTap={() => setSelected(true)}
              onDragEnd={(e) => {
                const newX = (e.target.x() - slideOrigin.x) / zoom;
                const newY = (e.target.y() - slideOrigin.y) / zoom;
                setDemoRect((r) => ({ ...r, x: newX, y: newY }));
              }}
              onTransformEnd={() => {
                const node = rectRef.current;
                if (!node) return;
                const sx = node.scaleX();
                const sy = node.scaleY();
                node.scaleX(1);
                node.scaleY(1);
                // node.width()/height() are slide-rendered px (= demoRect.* × zoom).
                // Apply the transformer scale, then convert back to slide-space px.
                setDemoRect({
                  x: (node.x() - slideOrigin.x) / zoom,
                  y: (node.y() - slideOrigin.y) / zoom,
                  width: Math.max(20, (node.width() * sx) / zoom),
                  height: Math.max(20, (node.height() * sy) / zoom),
                });
              }}
            />
            {selected && (
              <Transformer
                ref={trRef}
                rotateEnabled={false}
                boundBoxFunc={(oldBox, newBox) =>
                  newBox.width < 20 || newBox.height < 20 ? oldBox : newBox
                }
              />
            )}
            {/* Ruler ticks along top edge of slide (inches) */}
            <RulerTicks
              orientation="horizontal"
              originPx={slideOrigin.x}
              lengthInches={SLIDE_W_INCHES}
              zoom={zoom}
              perpendicularPx={slideOrigin.y - 6}
              theme={theme}
            />
            <RulerTicks
              orientation="vertical"
              originPx={slideOrigin.y}
              lengthInches={SLIDE_H_INCHES}
              zoom={zoom}
              perpendicularPx={slideOrigin.x - 6}
              theme={theme}
            />
          </Layer>
        </Stage>
      )}

      {/* Zoom + dimensions HUD */}
      <div
        className="editor-mono"
        style={{
          position: "absolute",
          bottom: 12,
          right: 16,
          padding: "6px 10px",
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 4,
          fontSize: 11,
          color: "var(--text-secondary)",
          display: "flex",
          gap: 12,
          alignItems: "center",
        }}
      >
        <span>{Math.round(zoom * 100)}%</span>
        <span style={{ opacity: 0.6 }}>•</span>
        <span>13.33 × 7.5 in</span>
        <span style={{ opacity: 0.6 }}>•</span>
        <span>{autoFit ? "fit" : "manual"}</span>
      </div>

      <div
        style={{
          position: "absolute",
          top: 12,
          left: 16,
          padding: "6px 10px",
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 4,
          fontSize: 11,
          color: "var(--text-muted)",
          maxWidth: 360,
        }}
      >
        Phase A2.1 — canvas frame + theme system. Drag the placeholder rect to
        verify konva interactions. Press <kbd>0</kbd> to fit, <kbd>1</kbd> for
        100%, <kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+scroll to zoom. Element creation
        and document-driven rendering land in the next chunk.
      </div>
    </div>
  );
}

function RulerTicks({
  orientation,
  originPx,
  lengthInches,
  zoom,
  perpendicularPx,
  theme,
}: {
  orientation: "horizontal" | "vertical";
  originPx: number;
  lengthInches: number;
  zoom: number;
  perpendicularPx: number;
  theme: "dark" | "light";
}) {
  const ticks: React.ReactElement[] = [];
  const tickColor = theme === "dark" ? "rgba(148,163,184,0.5)" : "rgba(71,85,105,0.5)";
  const major = 1; // every 1"
  for (let i = 0; i <= lengthInches; i += major) {
    const offset = originPx + i * PX_PER_INCH_AT_100 * zoom;
    if (orientation === "horizontal") {
      ticks.push(
        <Line
          key={`h-${i}`}
          points={[offset, perpendicularPx, offset, perpendicularPx + 5]}
          stroke={tickColor}
          strokeWidth={1}
          listening={false}
        />,
      );
    } else {
      ticks.push(
        <Line
          key={`v-${i}`}
          points={[perpendicularPx, offset, perpendicularPx + 5, offset]}
          stroke={tickColor}
          strokeWidth={1}
          listening={false}
        />,
      );
    }
  }
  return <>{ticks}</>;
}
