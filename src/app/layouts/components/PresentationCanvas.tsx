"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Stage,
  Layer,
  Rect,
  Transformer,
  Line,
  Text,
  Ellipse,
  Image as KonvaImage,
  Arrow,
  Group,
} from "react-konva";
import type Konva from "konva";
import { toast } from "sonner";
import {
  SLIDE_W_INCHES,
  SLIDE_H_INCHES,
  type MasterLayoutDocument,
} from "@/lib/ppt/master-layout";
import type {
  PresentationElement,
  PresentationSlideDocument,
} from "@/lib/ppt/presentation";
import type { UsePresentationReturn } from "../hooks/usePresentation";
import type { EditorTool } from "../hooks/useEditorTool";
import type { ChapterThemeData } from "../hooks/useChapterTheme";
import { useResolvedAssetUrl, useUrlImage } from "../lib/seed-assets";
import { computeBackgroundFitRect } from "../lib/background-fit";
import {
  resolvePresentationSlideBackground,
  type ResolvedPresentationBackground,
} from "@/lib/ppt/presentation-slide-background";

const PX_PER_INCH = 96;
const SLIDE_W_PX = SLIDE_W_INCHES * PX_PER_INCH;
const SLIDE_H_PX = SLIDE_H_INCHES * PX_PER_INCH;
const PADDING_PX = 32;

function computeFitZoom(viewportW: number, viewportH: number): number {
  if (viewportW <= 0 || viewportH <= 0) return 0.5;
  const sx = (viewportW - PADDING_PX * 2) / SLIDE_W_PX;
  const sy = (viewportH - PADDING_PX * 2) / SLIDE_H_PX;
  return Math.max(0.1, Math.min(2, Math.min(sx, sy)));
}

export function PresentationCanvas({
  theme,
  presentation,
  activeTool,
  onSelectTool,
  masterLayouts,
  chapterTheme,
}: {
  theme: "dark" | "light";
  presentation: UsePresentationReturn;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  masterLayouts: Record<string, MasterLayoutDocument>;
  chapterTheme?: ChapterThemeData | null;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(0.5);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoFit, setAutoFit] = useState(true);
  const trRef = useRef<Konva.Transformer>(null);
  const elementRefs = useRef<Map<string, Konva.Node>>(new Map());

  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const activeSlide = presentation.activeSlide;
  const defaultMasterDoc: MasterLayoutDocument | null = useMemo(() => {
    const values = Object.values(masterLayouts);
    if (values.length === 0) return null;
    return values.find((d) => d.templateKey === "welcome") ?? values[0] ?? null;
  }, [masterLayouts]);

  const assignedMasterDoc: MasterLayoutDocument | null = useMemo(() => {
    if (activeSlide?.masterLayoutId === "__blank__") return null;
    if (activeSlide?.masterLayoutId && masterLayouts[activeSlide.masterLayoutId]) {
      return masterLayouts[activeSlide.masterLayoutId];
    }
    return defaultMasterDoc;
  }, [activeSlide?.masterLayoutId, masterLayouts, defaultMasterDoc]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewport({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setViewport({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (autoFit && viewport.w > 0) {
      setZoom(computeFitZoom(viewport.w, viewport.h));
      setPan({ x: 0, y: 0 });
    }
  }, [viewport.w, viewport.h, autoFit]);

  // Attach transformer to selected element node
  useEffect(() => {
    const id = presentation.selectionId;
    const tr = trRef.current;
    if (!tr) return;
    const node = id ? elementRefs.current.get(id) : null;
    if (node) {
      tr.nodes([node]);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [presentation.selectionId, activeSlide]);

  const slideOrigin = useMemo(() => {
    const w = SLIDE_W_PX * zoom;
    const h = SLIDE_H_PX * zoom;
    const x = (viewport.w - w) / 2 + pan.x;
    const y = (viewport.h - h) / 2 + pan.y;
    return { x, y, w, h };
  }, [viewport, zoom, pan]);

  const pointerToSlideInches = (pointer: { x: number; y: number }) => {
    const slidePxX = (pointer.x - slideOrigin.x) / zoom;
    const slidePxY = (pointer.y - slideOrigin.y) / zoom;
    const inX = Math.max(0, Math.min(SLIDE_W_INCHES, slidePxX / PX_PER_INCH));
    const inY = Math.max(0, Math.min(SLIDE_H_INCHES, slidePxY / PX_PER_INCH));
    return { x: inX, y: inY };
  };

  const isCreating = activeTool !== "select" && activeTool !== "image";

  const onStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (activeTool !== "select" && activeTool !== "image") {
      const stage = e.target.getStage();
      const pointer = stage?.getPointerPosition();
      if (pointer) {
        const pt = pointerToSlideInches(pointer);
        const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (activeTool === "table") {
          presentation.addElement({
            id,
            type: "table",
            bbox: { x: pt.x, y: pt.y, w: 8, h: 3 },
            rows: 3,
            cols: 3,
            colWidths: [1.2, 3.6, 3.2],
            cells: [
              [
                { text: "#", font: { family: "Calibri", size: 14, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "center", verticalAlign: "middle" },
                { text: "Visitor Name", font: { family: "Calibri", size: 14, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
                { text: "Invited By", font: { family: "Calibri", size: 14, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
              ],
              [
                { text: "1", font: { family: "Calibri", size: 13, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
                { text: "", font: { family: "Calibri", size: 13, weight: 400, color: "#222222" }, align: "left", verticalAlign: "middle" },
                { text: "", font: { family: "Calibri", size: 13, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
              ],
              [
                { text: "2", font: { family: "Calibri", size: 13, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
                { text: "", font: { family: "Calibri", size: 13, weight: 400, color: "#222222" }, align: "left", verticalAlign: "middle" },
                { text: "", font: { family: "Calibri", size: 13, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
              ],
            ],
            borderColor: "#CBD5E1",
            borderWidth: 1,
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "media") {
          presentation.addElement({
            id,
            type: "media",
            bbox: { x: pt.x, y: pt.y, w: 1.5, h: 1.5 },
            assetId: "countdown_30s_240px_silent.mp4",
            mediaType: "video",
            durationSeconds: 30,
            autoPlay: true,
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "rect") {
          presentation.addElement({
            id,
            type: "rect",
            bbox: { x: pt.x, y: pt.y, w: 2.5, h: 1.5 },
            fill: { type: "solid", color: "#C8102E" },
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "text") {
          presentation.addElement({
            id,
            type: "text",
            bbox: { x: pt.x, y: pt.y, w: 4, h: 0.8 },
            text: "Text",
            font: { family: "Calibri", size: 24, weight: 400, color: "#0F172A" },
            align: "left",
            verticalAlign: "top",
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "ellipse") {
          presentation.addElement({
            id,
            type: "ellipse",
            bbox: { x: pt.x, y: pt.y, w: 2, h: 1.5 },
            fill: { type: "solid", color: "#228B22" },
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "line") {
          presentation.addElement({
            id,
            type: "line",
            from: { x: pt.x, y: pt.y },
            to: { x: pt.x + 2, y: pt.y },
            stroke: { color: "#C8102E", width: 2 },
          });
          onSelectTool("select");
          return;
        }
        if (activeTool === "arrow") {
          presentation.addElement({
            id,
            type: "arrow",
            from: { x: pt.x, y: pt.y },
            to: { x: pt.x + 2, y: pt.y },
            stroke: { color: "#C8102E", width: 2 },
          });
          onSelectTool("select");
          return;
        }
      }
    }

    if (e.target === e.target.getStage()) {
      presentation.setSelection(null);
    }
  };

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    if (!(e.evt.ctrlKey || e.evt.metaKey)) return;
    setAutoFit(false);
    const stage = e.target.getStage();
    if (!stage) return;
    const old = zoom;
    const direction = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const next = Math.max(0.1, Math.min(4, old * direction));
    setZoom(next);
  };

  if (!activeSlide) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-neutral-400">
        No active slide
      </div>
    );
  }

  const effectiveBg = resolvePresentationSlideBackground(
    activeSlide.background,
    assignedMasterDoc?.background,
    chapterTheme,
  );

  return (
    <div
      ref={wrapperRef}
      className="relative flex-1 overflow-hidden bg-neutral-900"
      style={{
        backgroundColor: theme === "dark" ? "#0F172A" : "#F1F5F9",
      }}
    >
      {viewport.w > 0 && (
        <Stage
          width={viewport.w}
          height={viewport.h}
          onWheel={onWheel}
          onMouseDown={onStageMouseDown}
        >
          <Layer>
            {/* Background */}
            <RenderBackground
              originX={slideOrigin.x}
              originY={slideOrigin.y}
              w={slideOrigin.w}
              h={slideOrigin.h}
              background={effectiveBg}
              theme={theme}
            />

            {/* Master Layout Chrome Layer (if layout assigned) */}
            {assignedMasterDoc ? (
              <Group x={slideOrigin.x} y={slideOrigin.y} scaleX={zoom} scaleY={zoom}>
                {assignedMasterDoc.elements.map((el) => (
                  <RenderMasterElement key={el.id} element={el} />
                ))}
              </Group>
            ) : null}

            {/* Custom Presentation Slide Elements Layer (Exact Z-order) */}
            <Group x={slideOrigin.x} y={slideOrigin.y} scaleX={zoom} scaleY={zoom}>
              {activeSlide.elements.map((el) => (
                <RenderPresentationElement
                  key={el.id}
                  element={el}
                  isSelected={presentation.selectionId === el.id}
                  isEditing={editingTextId === el.id}
                  onSelect={() => presentation.setSelection(el.id)}
                  onStartEditing={() => setEditingTextId(el.id)}
                  onChange={(partial) => presentation.updateElement(el.id, partial)}
                  registerRef={(node) => {
                    if (node) elementRefs.current.set(el.id, node);
                    else elementRefs.current.delete(el.id);
                  }}
                />
              ))}
            </Group>

            <Transformer
              ref={trRef}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 10 || newBox.height < 10) return oldBox;
                return newBox;
              }}
            />
          </Layer>
        </Stage>
      )}

      {/* Inline Text Editor Overlay */}
      {editingTextId ? (
        <InlineTextOverlay
          slide={activeSlide}
          editingId={editingTextId}
          zoom={zoom}
          slideOrigin={slideOrigin}
          onUpdate={(text) => presentation.updateElement(editingTextId, { text })}
          onClose={() => setEditingTextId(null)}
        />
      ) : null}

      {/* Zoom / Fit Controls */}
      <div
        className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs shadow-lg backdrop-blur"
        style={{
          background: "var(--panel)",
          color: "var(--text-primary)",
          border: "1px solid var(--border)",
        }}
      >
        <button
          type="button"
          onClick={() => {
            setAutoFit(true);
            setZoom(computeFitZoom(viewport.w, viewport.h));
            setPan({ x: 0, y: 0 });
          }}
          className="rounded px-2 py-0.5 hover:opacity-80 transition-opacity"
        >
          Reset Zoom ({Math.round(zoom * 100)}%)
        </button>
      </div>
    </div>
  );
}

function RenderBackground({
  originX,
  originY,
  w,
  h,
  background,
  theme,
}: {
  originX: number;
  originY: number;
  w: number;
  h: number;
  background: ResolvedPresentationBackground;
  theme: "dark" | "light";
}) {
  const assetUrl = useResolvedAssetUrl(
    background.type === "image" ? (background.assetId ?? null) : null,
  );
  const imageUrl = background.type === "image" ? (assetUrl ?? background.url ?? null) : null;
  const bgImg = useUrlImage(imageUrl);
  const fitRect =
    background.type === "image" && bgImg
      ? computeBackgroundFitRect(
          background.fit,
          w,
          h,
          bgImg.naturalWidth || bgImg.width,
          bgImg.naturalHeight || bgImg.height,
        )
      : null;

  return (
    <Group x={originX} y={originY}>
      {/* Outer Drop Shadow */}
      <Rect
        x={-4}
        y={-4}
        width={w + 8}
        height={h + 8}
        fill="transparent"
        shadowColor="#000000"
        shadowBlur={16}
        shadowOpacity={theme === "dark" ? 0.6 : 0.25}
        cornerRadius={4}
      />
      {background.type === "color" ? (
        <Rect x={0} y={0} width={w} height={h} fill={background.value} />
      ) : bgImg && fitRect ? (
        <KonvaImage
          x={fitRect.x}
          y={fitRect.y}
          width={fitRect.w}
          height={fitRect.h}
          image={bgImg}
        />
      ) : (
        <Rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
      )}
    </Group>
  );
}

function RenderPresentationElement({
  element,
  isSelected,
  isEditing,
  onSelect,
  onStartEditing,
  onChange,
  registerRef,
}: {
  element: PresentationElement;
  isSelected: boolean;
  isEditing: boolean;
  onSelect: () => void;
  onStartEditing: () => void;
  onChange: (partial: Partial<PresentationElement>) => void;
  registerRef: (node: Konva.Node | null) => void;
}) {
  const el = element;
  const imgObj = useUrlImage(el.type === "image" ? el.url || "" : "");

  if (el.type === "rect") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;
    return (
      <Rect
        ref={registerRef}
        x={x}
        y={y}
        width={width}
        height={height}
        fill={el.fill.type === "solid" ? el.fill.color : el.fill.from}
        stroke={el.stroke?.color}
        strokeWidth={el.stroke?.width}
        cornerRadius={(el.cornerRadius ?? 0) * PX_PER_INCH}
        rotation={el.rotation ?? 0}
        opacity={el.opacity ?? 1}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          const nx = e.target.x() / PX_PER_INCH;
          const ny = e.target.y() / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
        onTransformEnd={(e) => {
          const node = e.target;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          const nw = (node.width() * scaleX) / PX_PER_INCH;
          const nh = (node.height() * scaleY) / PX_PER_INCH;
          const nx = node.x() / PX_PER_INCH;
          const ny = node.y() / PX_PER_INCH;
          onChange({
            bbox: { x: nx, y: ny, w: Math.max(0.1, nw), h: Math.max(0.1, nh) },
            rotation: Math.round(node.rotation()),
          });
        }}
      />
    );
  }

  if (el.type === "ellipse") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;
    return (
      <Ellipse
        ref={registerRef}
        x={x + width / 2}
        y={y + height / 2}
        radiusX={width / 2}
        radiusY={height / 2}
        fill={el.fill.type === "solid" ? el.fill.color : el.fill.from}
        stroke={el.stroke?.color}
        strokeWidth={el.stroke?.width}
        rotation={el.rotation ?? 0}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          const nx = (e.target.x() - width / 2) / PX_PER_INCH;
          const ny = (e.target.y() - height / 2) / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
      />
    );
  }

  if (el.type === "text") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;
    return (
      <Text
        ref={registerRef}
        x={x}
        y={y}
        width={width}
        height={height}
        text={isEditing ? "" : el.text}
        fontFamily={el.font.family}
        fontSize={el.font.size}
        fontStyle={`${el.font.weight >= 600 ? "bold" : ""} ${el.font.italic ? "italic" : ""}`.trim()}
        textDecoration={el.font.underline ? "underline" : ""}
        fill={el.font.color}
        align={el.align}
        verticalAlign={el.verticalAlign}
        rotation={el.rotation ?? 0}
        draggable
        onClick={onSelect}
        onDblClick={onStartEditing}
        onDragEnd={(e) => {
          const nx = e.target.x() / PX_PER_INCH;
          const ny = e.target.y() / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
        onTransformEnd={(e) => {
          const node = e.target;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          const nw = (node.width() * scaleX) / PX_PER_INCH;
          const nh = (node.height() * scaleY) / PX_PER_INCH;
          onChange({
            bbox: { x: node.x() / PX_PER_INCH, y: node.y() / PX_PER_INCH, w: nw, h: nh },
            rotation: Math.round(node.rotation()),
          });
        }}
      />
    );
  }

  if (el.type === "image") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;

    return (
      <KonvaImage
        ref={registerRef}
        x={x}
        y={y}
        width={width}
        height={height}
        image={imgObj ?? undefined}
        rotation={el.rotation ?? 0}
        opacity={el.opacity ?? 1}
        draggable
        onClick={onSelect}
        onDragEnd={(e) => {
          const nx = e.target.x() / PX_PER_INCH;
          const ny = e.target.y() / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
        onTransformEnd={(e) => {
          const node = e.target;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          const nw = (node.width() * scaleX) / PX_PER_INCH;
          const nh = (node.height() * scaleY) / PX_PER_INCH;
          onChange({
            bbox: { x: node.x() / PX_PER_INCH, y: node.y() / PX_PER_INCH, w: nw, h: nh },
            rotation: Math.round(node.rotation()),
          });
        }}
      />
    );
  }

  if (el.type === "line" || el.type === "arrow") {
    const points = [
      el.from.x * PX_PER_INCH,
      el.from.y * PX_PER_INCH,
      el.to.x * PX_PER_INCH,
      el.to.y * PX_PER_INCH,
    ];
    if (el.type === "arrow") {
      return (
        <Arrow
          ref={registerRef}
          points={points}
          stroke={el.stroke.color}
          strokeWidth={el.stroke.width}
          pointerLength={10}
          pointerWidth={10}
          draggable
          onClick={onSelect}
        />
      );
    }
    return (
      <Line
        ref={registerRef}
        points={points}
        stroke={el.stroke.color}
        strokeWidth={el.stroke.width}
        draggable
        onClick={onSelect}
      />
    );
  }

  if (el.type === "table") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;
    const rows = el.rows || el.cells.length || 1;
    const cols = el.cols || (el.cells[0]?.length ?? 1);
    const colWidthsPx = el.colWidths
      ? el.colWidths.map((w) => w * PX_PER_INCH)
      : Array(cols).fill(width / cols);
    const rowHeightsPx = el.rowHeights
      ? el.rowHeights.map((h) => h * PX_PER_INCH)
      : Array(rows).fill(height / rows);

    return (
      <Group
        ref={registerRef}
        x={x}
        y={y}
        width={width}
        height={height}
        draggable
        onClick={onSelect}
        onDragEnd={(e) => {
          const nx = e.target.x() / PX_PER_INCH;
          const ny = e.target.y() / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
      >
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          stroke={el.borderColor || "#CBD5E1"}
          strokeWidth={el.borderWidth || 1}
        />
        {el.cells.map((row, rIdx) => {
          let cellY = 0;
          for (let r = 0; r < rIdx; r++) cellY += rowHeightsPx[r] || height / rows;
          const cellH = rowHeightsPx[rIdx] || height / rows;

          return row.map((cell, cIdx) => {
            let cellX = 0;
            for (let c = 0; c < cIdx; c++) cellX += colWidthsPx[c] || width / cols;
            const cellW = colWidthsPx[cIdx] || width / cols;

            return (
              <Group key={`cell-${rIdx}-${cIdx}`} x={cellX} y={cellY}>
                <Rect
                  x={0}
                  y={0}
                  width={cellW}
                  height={cellH}
                  fill={cell.fill?.type === "solid" ? cell.fill.color : "#FFFFFF"}
                  stroke={el.borderColor || "#E2E8F0"}
                  strokeWidth={0.5}
                />
                <Text
                  x={8}
                  y={cellH / 2 - 8}
                  width={cellW - 16}
                  height={cellH}
                  text={cell.text}
                  fontFamily={cell.font?.family || "Calibri"}
                  fontSize={cell.font?.size || 14}
                  fontStyle={cell.font?.weight && cell.font.weight >= 600 ? "bold" : "normal"}
                  fill={cell.font?.color || "#222222"}
                  align={cell.align || "left"}
                  verticalAlign="middle"
                  listening={false}
                />
              </Group>
            );
          });
        })}
      </Group>
    );
  }

  if (el.type === "media") {
    const x = el.bbox.x * PX_PER_INCH;
    const y = el.bbox.y * PX_PER_INCH;
    const width = el.bbox.w * PX_PER_INCH;
    const height = el.bbox.h * PX_PER_INCH;
    const label = el.durationSeconds ? `${el.durationSeconds}s Timer` : "Media Video";

    return (
      <Group
        ref={registerRef}
        x={x}
        y={y}
        width={width}
        height={height}
        draggable
        onClick={onSelect}
        onDragEnd={(e) => {
          const nx = e.target.x() / PX_PER_INCH;
          const ny = e.target.y() / PX_PER_INCH;
          onChange({ bbox: { ...el.bbox, x: nx, y: ny } });
        }}
      >
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill="#1E293B"
          stroke="#C8102E"
          strokeWidth={2}
          cornerRadius={6}
        />
        <Rect
          x={width / 2 - 16}
          y={height / 2 - 20}
          width={32}
          height={24}
          fill="#C8102E"
          cornerRadius={4}
        />
        <Text
          x={0}
          y={height / 2 + 8}
          width={width}
          text={label}
          fontFamily="Calibri"
          fontSize={12}
          fontStyle="bold"
          fill="#FFFFFF"
          align="center"
          listening={false}
        />
      </Group>
    );
  }

  return null;
}

function RenderMasterElement({ element }: { element: any }) {
  if (element.type === "rect") {
    return (
      <Rect
        x={element.bbox.x * PX_PER_INCH}
        y={element.bbox.y * PX_PER_INCH}
        width={element.bbox.w * PX_PER_INCH}
        height={element.bbox.h * PX_PER_INCH}
        fill={element.fill?.type === "solid" ? element.fill.color : element.fill?.from}
        stroke={element.stroke?.color}
        strokeWidth={element.stroke?.width}
        listening={false}
      />
    );
  }
  if (element.type === "text") {
    return (
      <Text
        x={element.bbox.x * PX_PER_INCH}
        y={element.bbox.y * PX_PER_INCH}
        width={element.bbox.w * PX_PER_INCH}
        height={element.bbox.h * PX_PER_INCH}
        text={element.text}
        fontFamily={element.font?.family ?? "Calibri"}
        fontSize={element.font?.size ?? 16}
        fill={element.font?.color ?? "#000000"}
        align={element.align ?? "left"}
        listening={false}
      />
    );
  }
  if (element.type === "table") {
    const x = element.bbox.x * PX_PER_INCH;
    const y = element.bbox.y * PX_PER_INCH;
    const width = element.bbox.w * PX_PER_INCH;
    const height = element.bbox.h * PX_PER_INCH;
    const rows = element.rows || element.cells?.length || 1;
    const cols = element.cols || (element.cells?.[0]?.length ?? 1);
    const colWidthsPx = element.colWidths
      ? element.colWidths.map((w: number) => w * PX_PER_INCH)
      : Array(cols).fill(width / cols);
    const rowHeightsPx = element.rowHeights
      ? element.rowHeights.map((h: number) => h * PX_PER_INCH)
      : Array(rows).fill(height / rows);

    return (
      <Group x={x} y={y} listening={false}>
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          stroke={element.borderColor || "#CBD5E1"}
          strokeWidth={element.borderWidth || 1}
        />
        {element.cells?.map((row: any[], rIdx: number) => {
          let cellY = 0;
          for (let r = 0; r < rIdx; r++) cellY += rowHeightsPx[r] || height / rows;
          const cellH = rowHeightsPx[rIdx] || height / rows;
          return row.map((cell: any, cIdx: number) => {
            let cellX = 0;
            for (let c = 0; c < cIdx; c++) cellX += colWidthsPx[c] || width / cols;
            const cellW = colWidthsPx[cIdx] || width / cols;
            return (
              <Group key={`mcell-${rIdx}-${cIdx}`} x={cellX} y={cellY}>
                <Rect
                  x={0}
                  y={0}
                  width={cellW}
                  height={cellH}
                  fill={cell.fill?.type === "solid" ? cell.fill.color : "#FFFFFF"}
                  stroke={element.borderColor || "#E2E8F0"}
                  strokeWidth={0.5}
                />
                <Text
                  x={6}
                  y={cellH / 2 - 7}
                  width={cellW - 12}
                  text={cell.text}
                  fontFamily={cell.font?.family || "Calibri"}
                  fontSize={cell.font?.size || 13}
                  fontStyle={cell.font?.weight && cell.font.weight >= 600 ? "bold" : "normal"}
                  fill={cell.font?.color || "#222222"}
                  align={cell.align || "left"}
                />
              </Group>
            );
          });
        })}
      </Group>
    );
  }
  if (element.type === "media") {
    const x = element.bbox.x * PX_PER_INCH;
    const y = element.bbox.y * PX_PER_INCH;
    const width = element.bbox.w * PX_PER_INCH;
    const height = element.bbox.h * PX_PER_INCH;
    const label = element.durationSeconds ? `${element.durationSeconds}s Timer` : "Media Video";
    return (
      <Group x={x} y={y} listening={false}>
        <Rect x={0} y={0} width={width} height={height} fill="#1E293B" stroke="#C8102E" strokeWidth={2} cornerRadius={6} />
        <Rect x={width / 2 - 16} y={height / 2 - 20} width={32} height={24} fill="#C8102E" cornerRadius={4} />
        <Text x={0} y={height / 2 + 8} width={width} text={label} fontFamily="Calibri" fontSize={12} fontStyle="bold" fill="#FFFFFF" align="center" />
      </Group>
    );
  }
  return null;
}

function InlineTextOverlay({
  slide,
  editingId,
  zoom,
  slideOrigin,
  onUpdate,
  onClose,
}: {
  slide: PresentationSlideDocument;
  editingId: string;
  zoom: number;
  slideOrigin: { x: number; y: number };
  onUpdate: (text: string) => void;
  onClose: () => void;
}) {
  const el = slide.elements.find((e) => e.id === editingId && e.type === "text") as any;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(el?.text ?? "");

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, []);

  if (!el) return null;

  const left = slideOrigin.x + el.bbox.x * PX_PER_INCH * zoom;
  const top = slideOrigin.y + el.bbox.y * PX_PER_INCH * zoom;
  const width = el.bbox.w * PX_PER_INCH * zoom;
  const height = el.bbox.h * PX_PER_INCH * zoom;

  return (
    <textarea
      ref={textareaRef}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onUpdate(e.target.value);
      }}
      onBlur={() => {
        onUpdate(text);
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      style={{
        position: "absolute",
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        fontFamily: el.font?.family ?? "Inter",
        fontSize: `${(el.font?.size ?? 16) * zoom}px`,
        fontWeight: el.font?.weight ?? 400,
        fontStyle: el.font?.italic ? "italic" : "normal",
        color: el.font?.color ?? "#000000",
        textAlign: el.align ?? "left",
        background: "rgba(255,255,255,0.9)",
        border: "1px solid #3B82F6",
        outline: "none",
        resize: "none",
        zIndex: 100,
      }}
    />
  );
}
