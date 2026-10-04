"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Rect, Ellipse, Text as KonvaText, Transformer, Group, Image as KonvaImage } from "react-konva";
import type Konva from "konva";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "@/lib/ppt/master-layout";
import { mergeChapterThemeIntoDocument, normalizeLogos } from "@/lib/ppt/chapter-theme-elements";
import type { LayoutElement } from "@/lib/ppt/master-layout";
import type { ChapterThemeData } from "../hooks/useChapterTheme";
import { useAssetImage } from "../lib/seed-assets";
import { useChapterAssets } from "../lib/assets-context";
import {
  clampToSlide,
  computeLogoHeightIn,
  clampBandHeightIn,
  clampTimerSizeIn,
  pxToIn,
} from "../lib/brand-overlay-geometry";

type XYFn = (xIn: number, yIn: number) => { x: number; y: number };
type DimFn = (n: number) => number;

export function BrandOverlay({
  theme,
  onUpdateTheme,
  xy,
  dim,
  pxPerInch,
  slideOriginX,
  slideOriginY,
  docElements,
  suppressTimer = false,
  selectedId: propSelectedId,
  onSelectId,
  isEditingTextId,
  onStartEditingText,
}: {
  theme: ChapterThemeData | null;
  onUpdateTheme: (patch: Partial<ChapterThemeData>) => void;
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginX: number;
  slideOriginY: number;
  docElements?: LayoutElement[];
  suppressTimer?: boolean;
  selectedId?: string | null;
  onSelectId?: (id: string | null) => void;
  isEditingTextId?: string | null;
  onStartEditingText?: (id: string) => void;
}) {
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const selectedId = propSelectedId !== undefined ? propSelectedId : internalSelectedId;
  const handleSelect = (id: string | null) => {
    setInternalSelectedId(id);
    onSelectId?.(id);
  };

  const trRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());
  const { assets: chapterAssets } = useChapterAssets();
  const assetDimensions = useMemo(
    () => Object.fromEntries(chapterAssets.map((a) => [a.id, { width: a.width, height: a.height }])),
    [chapterAssets],
  );
  const hasTimerElement = useMemo(
    () => docElements?.some((e) => (e.type as string) === "timer" || e.id?.includes("timer")) ?? false,
    [docElements],
  );
  const showTimer = useMemo(
    () => !suppressTimer && (Boolean(theme?.timerEnabled) || hasTimerElement),
    [theme?.timerEnabled, hasTimerElement, suppressTimer],
  );
  const overlayTheme = useMemo(() => suppressTimer && theme ? { ...theme, timerEnabled: false } : theme, [theme, suppressTimer]);
  const mergedDocument = useMemo(
    () => mergeChapterThemeIntoDocument(null, overlayTheme, assetDimensions, { showTimer }),
    [overlayTheme, assetDimensions, showTimer],
  );

  const attachTransformer = (id: string) => {
    handleSelect(id);
    const node = nodeRefs.current.get(id);
    if (node && trRef.current) {
      trRef.current.nodes([node]);
      trRef.current.getLayer()?.batchDraw();
    }
  };

  // Sync transformer with external or internal selectedId
  useEffect(() => {
    if (!selectedId) {
      trRef.current?.nodes([]);
      trRef.current?.getLayer()?.batchDraw();
      return;
    }
    const node = nodeRefs.current.get(selectedId);
    if (node && trRef.current) {
      trRef.current.nodes([node]);
      trRef.current.getLayer()?.batchDraw();
    } else if (trRef.current) {
      trRef.current.nodes([]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [selectedId]);

  useEffect(() => {
    const stage = trRef.current?.getStage();
    if (!stage) return;
    const handler = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.target === stage) {
        handleSelect(null);
        trRef.current?.nodes([]);
      }
    };
    stage.on("mousedown.brandOverlayDeselect", handler);
    return () => {
      stage.off("mousedown.brandOverlayDeselect", handler);
    };
  }, [theme]);

  // Support pressing Delete / Backspace key to remove the selected chapter logo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!selectedId || !selectedId.startsWith("chapter-theme-logo-")) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        const index = parseInt(selectedId.replace("chapter-theme-logo-", ""), 10);
        if (!isNaN(index) && theme) {
          const currentLogos = normalizeLogos(theme);
          const nextLogos = currentLogos.filter((_, i) => i !== index);
          const patch: Partial<ChapterThemeData> = {
            logos: nextLogos,
            logoAssetId: nextLogos[0]?.assetId ?? null,
            logoXIn: nextLogos[0]?.xIn ?? null,
            logoYIn: nextLogos[0]?.yIn ?? null,
            logoWidthIn: nextLogos[0]?.widthIn ?? null,
            logoOpacity: nextLogos[0]?.opacity ?? null,
          };
          onUpdateTheme(patch);
          handleSelect(null);
          trRef.current?.nodes([]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId, theme, onUpdateTheme]);

  if (!theme) return null;

  const logos = normalizeLogos(theme);

  // Header/footer TEXT and the TIMER's static digit display reuse the exact
  // same merge the export pipeline uses — only their id-matched geometry
  // (position for text, position+size for timer) becomes interactive below;
  // their content/styling is still authored via the side panel.
  const mergedElements = mergedDocument?.elements ?? [];
  const headerTextEl = mergedElements.find((e) => e.id === "chapter-theme-header-text");
  const footerTextEl = mergedElements.find((e) => e.id === "chapter-theme-footer-text");
  const timerBgEl = mergedElements.find((e) => e.id === "chapter-theme-timer-bg");
  const timerTextEl = mergedElements.find((e) => e.id === "chapter-theme-timer-text");

  return (
    <Group>
      {/* Header band — height-only resize via a bottom-edge grip. Renders
          as an image when uploaded, or a solid colorPrimary fill otherwise. */}
      {theme.headerEnabled && (
        <BrandBandShape
          id="chapter-theme-header-band"
          assetId={theme.headerAssetId}
          color={theme.colorPrimary ?? "#C41230"}
          heightIn={theme.headerHeightIn ?? 0.6}
          opacity={theme.headerOpacity ?? 1}
          anchor="top"
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginY={slideOriginY}
          onResize={(heightIn) => onUpdateTheme({ headerHeightIn: clampBandHeightIn(heightIn) })}
        />
      )}

      {/* Footer band — height-only resize via a top-edge grip. Renders as
          an image when uploaded, or a solid colorSecondary fill otherwise. */}
      {theme.footerEnabled && (
        <BrandBandShape
          id="chapter-theme-footer-band"
          assetId={theme.footerAssetId}
          color={theme.colorSecondary ?? "#1A1A2E"}
          heightIn={theme.footerHeightIn ?? 1.1}
          opacity={theme.footerOpacity ?? 1}
          anchor="bottom"
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginY={slideOriginY}
          onResize={(heightIn) => onUpdateTheme({ footerHeightIn: clampBandHeightIn(heightIn) })}
        />
      )}

      {/* Header/footer text — position-only drag + inline editable */}
      {headerTextEl?.type === "text" && (
        <BrandTextShape
          id="chapter-theme-header-text"
          element={headerTextEl}
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginX={slideOriginX}
          slideOriginY={slideOriginY}
          selected={selectedId === "chapter-theme-header-text"}
          isEditingText={isEditingTextId === "chapter-theme-header-text"}
          registerRef={(n) => {
            if (n) nodeRefs.current.set("chapter-theme-header-text", n);
            else nodeRefs.current.delete("chapter-theme-header-text");
          }}
          onSelect={() => handleSelect("chapter-theme-header-text")}
          onStartEditing={() => onStartEditingText?.("chapter-theme-header-text")}
          onCommit={(xIn, yIn) => onUpdateTheme({ headerTextXIn: xIn, headerTextYIn: yIn } as Partial<ChapterThemeData>)}
        />
      )}
      {footerTextEl?.type === "text" && (
        <BrandTextShape
          id="chapter-theme-footer-text"
          element={footerTextEl}
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginX={slideOriginX}
          slideOriginY={slideOriginY}
          selected={selectedId === "chapter-theme-footer-text"}
          isEditingText={isEditingTextId === "chapter-theme-footer-text"}
          registerRef={(n) => {
            if (n) nodeRefs.current.set("chapter-theme-footer-text", n);
            else nodeRefs.current.delete("chapter-theme-footer-text");
          }}
          onSelect={() => handleSelect("chapter-theme-footer-text")}
          onStartEditing={() => onStartEditingText?.("chapter-theme-footer-text")}
          onCommit={(xIn, yIn) => onUpdateTheme({ footerTextXIn: xIn, footerTextYIn: yIn } as Partial<ChapterThemeData>)}
        />
      )}

      {/* Timer — drag position + uniform resize */}
      {timerBgEl && timerTextEl?.type === "text" && (
        <BrandTimerShape
          id="chapter-theme-timer"
          bgElement={timerBgEl}
          textElement={timerTextEl}
          theme={theme}
          xy={xy}
          dim={dim}
          pxPerInch={pxPerInch}
          slideOriginX={slideOriginX}
          slideOriginY={slideOriginY}
          selected={selectedId === "chapter-theme-timer"}
          registerRef={(n) => { if (n) nodeRefs.current.set("chapter-theme-timer", n); else nodeRefs.current.delete("chapter-theme-timer"); }}
          onSelect={() => attachTransformer("chapter-theme-timer")}
          onCommit={(patch) => onUpdateTheme(patch)}
        />
      )}

      {/* Chapter Logos — drag position + corner resize */}
      {logos.map((logo, idx) => {
        const logoId = `chapter-theme-logo-${idx}`;
        const dims = assetDimensions[logo.assetId];
        const heightIn =
          dims && dims.width > 0 ? logo.widthIn * (dims.height / dims.width) : logo.widthIn;
        return (
          <BrandLogoShape
            key={logoId}
            id={logoId}
            assetId={logo.assetId}
            xIn={logo.xIn}
            yIn={logo.yIn}
            widthIn={logo.widthIn}
            heightIn={heightIn}
            opacity={logo.opacity ?? 1}
            xy={xy}
            dim={dim}
            pxPerInch={pxPerInch}
            slideOriginX={slideOriginX}
            slideOriginY={slideOriginY}
            selected={selectedId === logoId}
            registerRef={(n) => {
              if (n) nodeRefs.current.set(logoId, n);
              else nodeRefs.current.delete(logoId);
            }}
            onSelect={() => attachTransformer(logoId)}
            onCommit={(patch) => {
              const currentLogos = normalizeLogos(theme);
              const nextLogos = currentLogos.map((l, i) =>
                i === idx ? { ...l, ...patch } : l
              );
              onUpdateTheme({
                logos: nextLogos,
                ...(idx === 0
                  ? {
                      logoAssetId: nextLogos[0].assetId,
                      logoXIn: nextLogos[0].xIn,
                      logoYIn: nextLogos[0].yIn,
                      logoWidthIn: nextLogos[0].widthIn,
                    }
                  : {}),
              });
            }}
          />
        );
      })}

      <Transformer
        ref={trRef}
        rotateEnabled={false}
        boundBoxFunc={(oldBox, newBox) => (newBox.width < 8 || newBox.height < 8 ? oldBox : newBox)}
      />
    </Group>
  );
}

// ── Logo: full drag + corner-resize (width only persisted; height derives) ──

function BrandLogoShape({
  id,
  assetId,
  xIn,
  yIn,
  widthIn,
  heightIn,
  opacity,
  xy,
  dim,
  pxPerInch,
  slideOriginX,
  slideOriginY,
  selected,
  registerRef,
  onSelect,
  onCommit,
}: {
  id: string;
  assetId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  heightIn: number;
  opacity: number;
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginX: number;
  slideOriginY: number;
  selected: boolean;
  registerRef: (n: Konva.Node | null) => void;
  onSelect: () => void;
  onCommit: (patch: { xIn: number; yIn: number; widthIn: number }) => void;
}) {
  const img = useAssetImage(assetId);
  const { x, y } = xy(xIn, yIn);
  if (!img) {
    return (
      <Group
        ref={(n) => registerRef(n)}
        x={x}
        y={y}
        draggable
        listening
        onMouseDown={(e) => {
          e.cancelBubble = true;
          onSelect();
        }}
      >
        <Rect
          width={dim(widthIn)}
          height={dim(heightIn)}
          fill="rgba(99, 102, 241, 0.12)"
          stroke="rgba(99, 102, 241, 0.6)"
          strokeWidth={1.5}
          dash={[4, 4]}
        />
        <KonvaText
          x={4}
          y={4}
          text="Logo"
          fontSize={10}
          fill="#6366f1"
        />
      </Group>
    );
  }
  return (
    <KonvaImage
      ref={(n) => registerRef(n)}
      x={x}
      y={y}
      width={dim(widthIn)}
      height={dim(heightIn)}
      image={img}
      opacity={opacity}
      draggable
      listening
      onMouseDown={(e) => { e.cancelBubble = true; onSelect(); }}
      onDragEnd={(e) => {
        const { x: cx, y: cy } = clampToSlide(
          pxToIn(e.target.x(), slideOriginX, pxPerInch),
          pxToIn(e.target.y(), slideOriginY, pxPerInch),
          widthIn,
          heightIn,
        );
        onCommit({ xIn: cx, yIn: cy, widthIn });
      }}
      onTransformEnd={(e) => {
        const node = e.target;
        const newWidthIn = (node.width() * node.scaleX()) / pxPerInch;
        node.scaleX(1);
        node.scaleY(1);
        const { x: cx, y: cy } = clampToSlide(
          pxToIn(node.x(), slideOriginX, pxPerInch),
          pxToIn(node.y(), slideOriginY, pxPerInch),
          newWidthIn,
          heightIn,
        );
        onCommit({ xIn: cx, yIn: cy, widthIn: Math.max(0.2, newWidthIn) });
      }}
    />
  );
}

// ── Header/footer band: full-width, height-only resize via one edge grip ──

function BrandBandShape({
  id,
  assetId,
  color,
  heightIn,
  opacity,
  anchor,
  xy,
  dim,
  pxPerInch,
  slideOriginY,
  onResize,
}: {
  id: string;
  assetId: string | null;
  color: string;
  heightIn: number;
  opacity: number;
  anchor: "top" | "bottom";
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginY: number;
  onResize: (heightIn: number) => void;
}) {
  const img = useAssetImage(assetId);
  const yIn = anchor === "top" ? 0 : SLIDE_H_INCHES - heightIn;
  const { x, y } = xy(0, yIn);
  const gripY = anchor === "top" ? y + dim(heightIn) : y;

  return (
    // NOTE: deviates from the brief's literal `<Group listening={false} id={id}>`
    // — Konva's Node#_isListening() walks the parent chain, so a
    // listening=false ancestor makes EVERY descendant (including the grip
    // Rect below, despite its own explicit listening={true}) permanently
    // non-interactive. That silently broke the band resize handle entirely
    // (confirmed empirically: dragging the grip never fired onResize).
    // Moving `listening={false}` onto the band's visual fill (image or
    // solid-color Rect) preserves the original intent — the band artwork
    // stays inert so drags elsewhere on the band do nothing — while letting
    // the grip Rect actually receive pointer events.
    <Group id={id}>
      {assetId && img ? (
        <KonvaImage
          x={x}
          y={y}
          width={dim(SLIDE_W_INCHES)}
          height={dim(heightIn)}
          image={img}
          opacity={opacity}
          listening={false}
        />
      ) : (
        <Rect
          x={x}
          y={y}
          width={dim(SLIDE_W_INCHES)}
          height={dim(heightIn)}
          fill={color}
          opacity={opacity}
          listening={false}
        />
      )}
      <Rect
        x={x}
        y={gripY - 3}
        width={dim(SLIDE_W_INCHES)}
        height={6}
        fill="rgba(255,255,255,0.01)"
        listening
        draggable
        onDragMove={(e) => {
          const pointerYIn = (e.target.y() + 3 - slideOriginY) / pxPerInch;
          const newHeightIn = anchor === "top" ? pointerYIn : SLIDE_H_INCHES - pointerYIn;
          onResize(newHeightIn);
          e.target.y(gripY - 3); // grip snaps back; band redraws from state
        }}
      />
    </Group>
  );
}

// ── Header/footer text: position drag + inline edit ──

function BrandTextShape({
  id,
  element,
  xy,
  dim,
  pxPerInch,
  slideOriginX,
  slideOriginY,
  selected,
  isEditingText,
  registerRef,
  onSelect,
  onStartEditing,
  onCommit,
}: {
  id: string;
  element: Extract<import("@/lib/ppt/master-layout").LayoutElement, { type: "text" }>;
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginX: number;
  slideOriginY: number;
  selected?: boolean;
  isEditingText?: boolean;
  registerRef?: (n: Konva.Node | null) => void;
  onSelect?: () => void;
  onStartEditing?: () => void;
  onCommit: (xIn: number, yIn: number) => void;
}) {
  const { x, y } = xy(element.bbox.x, element.bbox.y);
  const w = dim(element.bbox.w);
  const h = dim(element.bbox.h);

  return (
    <Group
      ref={(n) => registerRef?.(n)}
      x={x}
      y={y}
      draggable
      listening
      onMouseDown={(e) => {
        e.cancelBubble = true;
        onSelect?.();
      }}
      onDblClick={(e) => {
        e.cancelBubble = true;
        onStartEditing?.();
      }}
      onDragEnd={(e) => {
        const { x: cx, y: cy } = clampToSlide(
          (e.target.x() - slideOriginX) / pxPerInch,
          (e.target.y() - slideOriginY) / pxPerInch,
          element.bbox.w,
          element.bbox.h,
        );
        onCommit(cx, cy);
      }}
    >
      <Rect
        width={w}
        height={h}
        fill="rgba(0,0,0,0.001)"
        stroke={selected ? "#0284c7" : undefined}
        strokeWidth={selected ? 1.5 : 0}
        dash={selected ? [4, 4] : undefined}
      />
      <KonvaText
        width={w}
        height={h}
        text={isEditingText ? "" : element.text}
        fontFamily={element.font.family}
        fontSize={(element.font.size * pxPerInch) / 72}
        fontStyle={`${element.font.italic ? "italic" : "normal"} ${element.font.weight >= 600 ? "bold" : "normal"}`}
        fill={element.font.color}
        align={element.align}
        verticalAlign={element.verticalAlign}
      />
    </Group>
  );
}

// ── Timer: drag position + uniform resize ──

function BrandTimerShape({
  id,
  bgElement,
  textElement,
  theme,
  xy,
  dim,
  pxPerInch,
  slideOriginX,
  slideOriginY,
  selected,
  registerRef,
  onSelect,
  onCommit,
}: {
  id: string;
  bgElement: import("@/lib/ppt/master-layout").LayoutElement;
  textElement: Extract<import("@/lib/ppt/master-layout").LayoutElement, { type: "text" }>;
  theme: ChapterThemeData | null;
  xy: XYFn;
  dim: DimFn;
  pxPerInch: number;
  slideOriginX: number;
  slideOriginY: number;
  selected: boolean;
  registerRef: (n: Konva.Node | null) => void;
  onSelect: () => void;
  onCommit: (patch: { timerXIn: number; timerYIn: number; timerSizeIn: number }) => void;
}) {
  const initialDuration = useMemo(() => {
    const parsed = parseInt(textElement.text, 10);
    return isNaN(parsed) ? (theme?.timerSeconds ?? 30) : parsed;
  }, [textElement.text, theme?.timerSeconds]);

  const [isRunning, setIsRunning] = useState(false);
  const [currentSec, setCurrentSec] = useState<number>(initialDuration);

  useEffect(() => {
    if (!isRunning) {
      setCurrentSec(initialDuration);
    }
  }, [initialDuration, isRunning]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => {
      setCurrentSec((prev) => {
        if (theme?.timerDirection === "up") {
          if (prev >= initialDuration) {
            setIsRunning(false);
            return initialDuration;
          }
          return prev + 1;
        } else {
          if (prev <= 1) {
            setIsRunning(false);
            return 0;
          }
          return prev - 1;
        }
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning, initialDuration, theme?.timerDirection]);

  if (bgElement.type !== "rect" && bgElement.type !== "ellipse") return null;
  const { x, y } = xy(bgElement.bbox.x, bgElement.bbox.y);
  const size = dim(bgElement.bbox.w);

  const commitFromNode = (node: Konva.Node) => {
    const sizeIn = clampTimerSizeIn(bgElement.bbox.w * node.scaleX());
    const { x: cx, y: cy } = clampToSlide(
      pxToIn(node.x(), slideOriginX, pxPerInch),
      pxToIn(node.y(), slideOriginY, pxPerInch),
      sizeIn,
      sizeIn,
    );
    node.scaleX(1);
    node.scaleY(1);
    onCommit({ timerXIn: cx, timerYIn: cy, timerSizeIn: sizeIn });
  };

  return (
    <Group
      id={id}
      ref={(n) => registerRef(n)}
      x={x}
      y={y}
      draggable
      listening
      onMouseDown={(e) => { e.cancelBubble = true; onSelect(); }}
      onDblClick={(e) => { e.cancelBubble = true; setIsRunning((r) => !r); }}
      onDragEnd={(e) => commitFromNode(e.target)}
      onTransformEnd={(e) => commitFromNode(e.target)}
    >
      {bgElement.type === "ellipse" ? (
        <Ellipse x={size / 2} y={size / 2} radiusX={size / 2} radiusY={size / 2} fill={bgElement.fill.type === "solid" ? bgElement.fill.color : "#000000"} />
      ) : (
        <Rect width={size} height={size} fill={bgElement.fill.type === "solid" ? bgElement.fill.color : "#000000"} cornerRadius={bgElement.cornerRadius ? dim(bgElement.cornerRadius) : 0} />
      )}
      <KonvaText
        width={size}
        height={size}
        text={String(currentSec)}
        fontFamily={textElement.font.family}
        fontSize={size * 0.4}
        fontStyle="bold"
        fill={textElement.font.color}
        align="center"
        verticalAlign="middle"
        listening={false}
      />
    </Group>
  );
}
