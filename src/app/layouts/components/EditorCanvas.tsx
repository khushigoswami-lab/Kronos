"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Stage, Layer, Rect, Transformer, Line, Text, Ellipse, Circle, Group, Image as KonvaImage, Shape } from "react-konva";
import { toast } from "sonner";
import type Konva from "konva";
import {
  SLIDE_W_INCHES,
  SLIDE_H_INCHES,
  type LayoutElement,
  type LayoutSlot,
  type LayoutFontSpec,
  type LayoutBackground,
  type LayoutBBox,
  type MasterLayoutDocument,
  type PhotoShape,
} from "@/lib/ppt/master-layout";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type { ChapterThemeData } from "../hooks/useChapterTheme";
import type { EditorTool } from "../hooks/useEditorTool";
import { arrangePhotosInBbox } from "../lib/arrange-photos";
import { useAssetImage, useUrlImage, useResolvedAssetUrl } from "../lib/seed-assets";
import { useChapterAssets } from "../lib/assets-context";
import { computeBackgroundFitRect } from "../lib/background-fit";
import { resolveSlideBackground } from "@/lib/ppt/resolve-slide-background";
import {
  resolveSlotPreviewText,
  resolveSlotFontStyle,
  resolveSlotVerticalAlign,
} from "../lib/slot-render-helpers";
import { BrandOverlay } from "./BrandOverlay";
import { FloatingSelectionToolbar } from "./FloatingSelectionToolbar";
import { SlideQuickInsertBar } from "./SlideQuickInsertBar";
import { normalizeLogos } from "@/lib/ppt/chapter-theme-elements";
import { managedLayoutHasTimerBinding } from "@/lib/ppt/managed-layout-geometry";
import {
  clampCanvasElementToContentBounds,
  createManagedLayoutCanvasState,
} from "../lib/managed-layout-canvas-state";

const PX_PER_INCH = 96;
const SLIDE_W_PX = SLIDE_W_INCHES * PX_PER_INCH;
const SLIDE_H_PX = SLIDE_H_INCHES * PX_PER_INCH;
// Tight padding so the slide dominates the canvas backdrop. The library rail
// gets thumbnails for navigation; the main canvas's job is to make the active
// slide as readable as possible.
const PADDING_PX = 32;
// Mock photo count is now per-session state lifted to LayoutsEditor so admins
// can preview at 2..10 members. Default 8 set in LayoutsEditor.

function computeFitZoom(viewportW: number, viewportH: number): number {
  if (viewportW <= 0 || viewportH <= 0) return 0.5;
  const sx = (viewportW - PADDING_PX * 2) / SLIDE_W_PX;
  const sy = (viewportH - PADDING_PX * 2) / SLIDE_H_PX;
  return Math.max(0.1, Math.min(2, Math.min(sx, sy)));
}

export function EditorCanvas({
  theme,
  document: docState,
  activeTool,
  onSelectTool,
  previewCount,
  chapterTheme,
  onUpdateChapterTheme,
  chapterId,
}: {
  theme: "dark" | "light";
  document: LayoutDocumentState;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  previewCount: number;
  chapterTheme?: ChapterThemeData | null;
  onUpdateChapterTheme: (patch: Partial<ChapterThemeData>) => void;
  chapterId?: string | null;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(0.5);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoFit, setAutoFit] = useState(true);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [initialTypedChar, setInitialTypedChar] = useState<string | null>(null);
  const [showBrandOverlay, setShowBrandOverlay] = useState<boolean>(true);
  const [videoLightbox, setVideoLightbox] = useState<{ url: string; name: string } | null>(null);
  // Drag-to-create state. Coordinates are slide-inches (not pixels) so the
  // preview stays aligned regardless of zoom/pan.
  const [pendingDrag, setPendingDrag] = useState<
    { start: { x: number; y: number }; current: { x: number; y: number } } | null
  >(null);
  const trRef = useRef<Konva.Transformer>(null);
  const elementRefs = useRef<Map<string, Konva.Node>>(new Map());
  const { assets: chapterAssets } = useChapterAssets();
  const assetDimensions = useMemo(
    () => Object.fromEntries(chapterAssets.map((asset) => [asset.id, { width: asset.width, height: asset.height }])),
    [chapterAssets],
  );
  const managedTheme = useMemo(
    () => ({
      headerEnabled: chapterTheme?.headerEnabled,
      headerHeightIn: chapterTheme?.headerHeightIn,
      headerAssetId: chapterTheme?.headerAssetId,
      headerText: chapterTheme?.headerText,
      headerTextXIn: chapterTheme?.headerTextXIn,
      headerTextYIn: chapterTheme?.headerTextYIn,
      footerEnabled: chapterTheme?.footerEnabled,
      footerHeightIn: chapterTheme?.footerHeightIn,
      footerAssetId: chapterTheme?.footerAssetId,
      footerText: chapterTheme?.footerText,
      footerTextXIn: chapterTheme?.footerTextXIn,
      footerTextYIn: chapterTheme?.footerTextYIn,
      timerEnabled: chapterTheme?.timerEnabled,
      timerXIn: chapterTheme?.timerXIn,
      timerYIn: chapterTheme?.timerYIn,
      timerSizeIn: chapterTheme?.timerSizeIn,
      logos: chapterTheme ? normalizeLogos(chapterTheme) : [],
      assetDimensions,
    }),
    [assetDimensions, chapterTheme],
  );
  const managedCanvas = useMemo(
    () => createManagedLayoutCanvasState(docState.doc, managedTheme),
    [docState.doc, managedTheme],
  );
  const displayDoc = managedCanvas.displayDocument;

  const resolvedBackground: LayoutBackground = managedCanvas.suppressChapterChrome
    ? displayDoc.background.type === "color" ||
      (displayDoc.background.type === "image" && Boolean(displayDoc.background.assetId))
      ? displayDoc.background
      : { type: "color", value: "#000000" }
    : resolveSlideBackground(displayDoc.background, chapterTheme);

  useEffect(() => {
    if (managedCanvas.error) {
      toast.error(managedCanvas.error, { id: "managed-layout-geometry-error" });
    }
  }, [managedCanvas.error]);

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

  // Wire transformer to selected node.
  useEffect(() => {
    const id = docState.selectionId;
    const tr = trRef.current;
    if (!tr) return;
    const node = id ? elementRefs.current.get(id) : null;
    if (node) {
      tr.nodes([node]);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [docState.selectionId, displayDoc]);

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    if (!(e.evt.ctrlKey || e.evt.metaKey)) return;
    setAutoFit(false);
    const stage = e.target.getStage();
    if (!stage) return;
    const old = zoom;
    const direction = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const next = Math.max(0.1, Math.min(4, old * direction));
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const slideOriginX = (viewport.w - SLIDE_W_PX * old) / 2 + pan.x;
    const slideOriginY = (viewport.h - SLIDE_H_PX * old) / 2 + pan.y;
    const slideX = (pointer.x - slideOriginX) / old;
    const slideY = (pointer.y - slideOriginY) / old;
    const newSlideOriginX = pointer.x - slideX * next;
    const newSlideOriginY = pointer.y - slideY * next;
    setZoom(next);
    setPan({
      x: newSlideOriginX - (viewport.w - SLIDE_W_PX * next) / 2,
      y: newSlideOriginY - (viewport.h - SLIDE_H_PX * next) / 2,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA") return;

      if (e.key === "0") setAutoFit(true);
      else if (e.key === "1") {
        setAutoFit(false);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        docState.undo();
      } else if ((e.metaKey || e.ctrlKey) && (e.key === "Z" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        docState.redo();
      } else if (e.key === "Escape") {
        docState.setSelection(null);
        setEditingTextId(null);
        setInitialTypedChar(null);
      } else if ((e.key === "Enter" || e.key === "F2") && docState.selectionId) {
        const id = docState.selectionId;
        const isTextEl = displayDoc.elements.some((el) => el.id === id && el.type === "text");
        const isTextSlot = displayDoc.slots.some((s) => s.id === id && (s.kind === "title" || s.kind === "subtitle" || s.kind === "body"));
        const isBrandText = !managedCanvas.suppressChapterChrome &&
          (id === "chapter-theme-header-text" || id === "chapter-theme-footer-text");
        if (isTextEl || isTextSlot || isBrandText) {
          e.preventDefault();
          setInitialTypedChar(null);
          setEditingTextId(id);
        }
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1 &&
        docState.selectionId &&
        editingTextId === null
      ) {
        const id = docState.selectionId;
        const isTextEl = displayDoc.elements.some((el) => el.id === id && el.type === "text");
        const isTextSlot = displayDoc.slots.some((s) => s.id === id && (s.kind === "title" || s.kind === "subtitle" || s.kind === "body"));
        const isBrandText = !managedCanvas.suppressChapterChrome &&
          (id === "chapter-theme-header-text" || id === "chapter-theme-footer-text");
        if (isTextEl || isTextSlot || isBrandText) {
          e.preventDefault();
          setInitialTypedChar(e.key);
          setEditingTextId(id);
        }
      } else if ((e.key === "Delete" || e.key === "Backspace") && docState.selectionId) {
        e.preventDefault();
        const id = docState.selectionId;
        if (displayDoc.slots.some((s) => s.id === id)) {
          docState.removeSlot(id);
        } else if (displayDoc.elements.some((el) => el.id === id)) {
          docState.removeElement(id);
        } else if (id.startsWith("chapter-theme-logo-") && chapterTheme) {
          const idx = parseInt(id.replace("chapter-theme-logo-", ""), 10);
          const currentLogos = chapterTheme.logos ? [...chapterTheme.logos] : [];
          const nextLogos = currentLogos.filter((_, i) => i !== idx);
          onUpdateChapterTheme({
            logos: nextLogos,
            logoAssetId: nextLogos[0]?.assetId ?? null,
          });
        }
        docState.setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [docState, chapterTheme, onUpdateChapterTheme, editingTextId, displayDoc, managedCanvas.suppressChapterChrome]);

  const slideOrigin = {
    x: (viewport.w - SLIDE_W_PX * zoom) / 2 + pan.x,
    y: (viewport.h - SLIDE_H_PX * zoom) / 2 + pan.y,
  };

  // Convert layout-document inches → on-screen px (relative to slide origin).
  const xy = (xIn: number, yIn: number) => ({
    x: slideOrigin.x + xIn * PX_PER_INCH * zoom,
    y: slideOrigin.y + yIn * PX_PER_INCH * zoom,
  });
  const dim = (n: number) => n * PX_PER_INCH * zoom;

  // Convert pointer (canvas px) → slide inches, clamped to slide bounds.
  const pointerToSlide = (pointer: { x: number; y: number }) => {
    const xIn = (pointer.x - slideOrigin.x) / (PX_PER_INCH * zoom);
    const yIn = (pointer.y - slideOrigin.y) / (PX_PER_INCH * zoom);
    if (!managedCanvas.enforceContentBounds) {
      return {
        x: Math.max(0, Math.min(SLIDE_W_INCHES, xIn)),
        y: Math.max(0, Math.min(SLIDE_H_INCHES, yIn)),
      };
    }
    const bounds = managedCanvas.contentBounds;
    return {
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.w, xIn)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.h, yIn)),
    };
  };

  // Drag-to-create handlers. Active when activeTool != "select". The
  // "image" tool is excluded — it has no useful drag-a-box preview since
  // the admin hasn't picked an asset yet; picking one in the right rail's
  // Uploads panel inserts the element directly instead (see
  // EditorRightRail's onInsertImage).
  const isCreating = activeTool !== "select" && activeTool !== "image";

  const onStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const pointer = e.target.getStage()?.getPointerPosition();
    if (pointer) {
      const isInsideCanvas = managedCanvas.enforceContentBounds
        ? pointer.x >= slideOrigin.x + managedCanvas.contentBounds.x * PX_PER_INCH * zoom &&
          pointer.x <= slideOrigin.x + (managedCanvas.contentBounds.x + managedCanvas.contentBounds.w) * PX_PER_INCH * zoom &&
          pointer.y >= slideOrigin.y + managedCanvas.contentBounds.y * PX_PER_INCH * zoom &&
          pointer.y <= slideOrigin.y + (managedCanvas.contentBounds.y + managedCanvas.contentBounds.h) * PX_PER_INCH * zoom
        : pointer.x >= slideOrigin.x &&
          pointer.x <= slideOrigin.x + SLIDE_W_PX * zoom &&
          pointer.y >= slideOrigin.y &&
          pointer.y <= slideOrigin.y + SLIDE_H_PX * zoom;

      if (!isInsideCanvas && isCreating) {
        toast.error("New elements can only be created inside the slide canvas", {
          id: "backdrop-create-warning",
        });
        return;
      }
    }

    if (!isCreating) {
      // Select-mode: clicking empty stage deselects.
      if (e.target === e.target.getStage()) docState.setSelection(null);
      return;
    }
    if (!pointer) return;
    const start = pointerToSlide(pointer);
    setPendingDrag({ start, current: start });
  };

  const onStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!pendingDrag) return;
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    setPendingDrag((prev) =>
      prev ? { ...prev, current: pointerToSlide(pointer) } : null,
    );
  };

  const onStageMouseUp = () => {
    if (!pendingDrag) {
      return;
    }
    const { start, current } = pendingDrag;
    setPendingDrag(null);

    const newEl = makeNewElement(activeTool, start, current);
    if (newEl) {
      docState.addElement(managedCanvas.toBaseElement(
        clampCanvasElementToContentBounds(newEl, managedCanvas.contentBounds, managedCanvas.enforceContentBounds),
      ));
      docState.setSelection(newEl.id);
    }
    // Snap back to select tool — single-shot creation per click matches
    // common design tools (Figma's behavior).
    onSelectTool("select");
  };

  type EditingTarget =
    | { kind: "element"; target: Extract<LayoutElement, { type: "text" }> }
    | { kind: "slot"; target: Extract<LayoutSlot, { kind: "title" | "subtitle" | "body" }> }
    | {
        kind: "brand-header";
        text: string;
        bbox: { x: number; y: number; w: number; h: number };
        font: LayoutFontSpec;
        align: "left" | "center" | "right";
      }
    | {
        kind: "brand-footer";
        text: string;
        bbox: { x: number; y: number; w: number; h: number };
        font: LayoutFontSpec;
        align: "left" | "center" | "right";
      };

  const editingTarget = useMemo<EditingTarget | null>(() => {
    if (!editingTextId) return null;
    if (managedCanvas.suppressChapterChrome && (
      editingTextId === "chapter-theme-header-text" || editingTextId === "chapter-theme-footer-text"
    )) return null;
    const el = displayDoc.elements.find(
      (e) => e.id === editingTextId && e.type === "text"
    ) as Extract<LayoutElement, { type: "text" }> | undefined;
    if (el) return { kind: "element", target: el };

    const slot = displayDoc.slots.find(
      (s) => s.id === editingTextId && (s.kind === "title" || s.kind === "subtitle" || s.kind === "body")
    ) as Extract<LayoutSlot, { kind: "title" | "subtitle" | "body" }> | undefined;
    if (slot) return { kind: "slot", target: slot };

    if (editingTextId === "chapter-theme-header-text" && chapterTheme) {
      return {
        kind: "brand-header",
        text: chapterTheme.headerText || "",
        bbox: {
          x: chapterTheme.headerTextXIn ?? 0.5,
          y: chapterTheme.headerTextYIn ?? 0.2,
          w: 5.0,
          h: 0.6,
        },
        font: {
          family: "Calibri",
          size: chapterTheme.headerTextSize ?? 12,
          weight: chapterTheme.headerTextBold ? 700 : 400,
          italic: chapterTheme.headerTextItalic ?? false,
          color: chapterTheme.headerTextColor || "#666666",
        },
        align: "left",
      };
    }

    if (editingTextId === "chapter-theme-footer-text" && chapterTheme) {
      return {
        kind: "brand-footer",
        text: chapterTheme.footerText || "",
        bbox: {
          x: chapterTheme.footerTextXIn ?? 2.5,
          y: chapterTheme.footerTextYIn ?? 6.8,
          w: 8.333,
          h: 0.5,
        },
        font: {
          family: "Calibri",
          size: chapterTheme.footerTextSize ?? 12,
          weight: chapterTheme.footerTextBold ? 700 : 400,
          italic: chapterTheme.footerTextItalic ?? false,
          color: chapterTheme.footerTextColor || "#666666",
        },
        align: "center",
      };
    }

    return null;
  }, [editingTextId, displayDoc.elements, displayDoc.slots, chapterTheme, managedCanvas.suppressChapterChrome]);

  const handleAddText = () => {
    const newId = `text-${Date.now()}`;
    const newEl: LayoutElement = {
      id: newId,
      type: "text",
      bbox: { x: 3.5, y: 2.8, w: 6.333, h: 1.0 },
      font: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
      text: "Click to add text",
      align: "center",
      verticalAlign: "middle",
    };
    docState.addElement(managedCanvas.toBaseElement(
      clampCanvasElementToContentBounds(newEl, managedCanvas.contentBounds, managedCanvas.enforceContentBounds),
    ));
    docState.setSelection(newId);
    setEditingTextId(newId);
    toast.success("New text box added! Type your text.");
  };

  const handleAddImage = (assetId: string) => {
    const newId = `img-${Date.now()}`;
    const newEl: LayoutElement = {
      id: newId,
      type: "image",
      bbox: { x: 4.0, y: 2.0, w: 5.333, h: 3.5 },
      assetId,
    };
    docState.addElement(managedCanvas.toBaseElement(
      clampCanvasElementToContentBounds(newEl, managedCanvas.contentBounds, managedCanvas.enforceContentBounds),
    ));
    docState.setSelection(newId);
  };

  const handleAddShape = () => {
    const newId = `rect-${Date.now()}`;
    const newEl: LayoutElement = {
      id: newId,
      type: "rect",
      bbox: { x: 4.5, y: 2.5, w: 4.333, h: 2.5 },
      fill: { type: "solid", color: "#C8102E" },
      cornerRadius: 0.1,
    };
    docState.addElement(managedCanvas.toBaseElement(
      clampCanvasElementToContentBounds(newEl, managedCanvas.contentBounds, managedCanvas.enforceContentBounds),
    ));
    docState.setSelection(newId);
    toast.success("Shape added to slide!");
  };

  const handleDragMove = () => {
    trRef.current?.update();
    trRef.current?.getLayer()?.batchDraw();
  };

  return (
    <div
      ref={wrapperRef}
      className="editor-canvas-backdrop"
      style={{ flex: 1, position: "relative", overflow: "hidden" }}
    >
      {viewport.w > 0 && (
        <Stage
          width={viewport.w}
          height={viewport.h}
          onWheel={onWheel}
          onMouseDown={onStageMouseDown}
          onMouseMove={onStageMouseMove}
          onMouseUp={onStageMouseUp}
          style={{ cursor: isCreating ? "crosshair" : "default" }}
        >
          <Layer>
            {/* Slide surface with theme-driven shadow + bg fill */}
            <SlideBackground
              x={slideOrigin.x}
              y={slideOrigin.y}
              w={SLIDE_W_PX * zoom}
              h={SLIDE_H_PX * zoom}
              background={resolvedBackground}
              theme={theme}
            />

            {/* Chapter branding (Only rendered when user toggles branding preview ON) */}
            {showBrandOverlay && !managedCanvas.suppressChapterChrome ? (
              <BrandOverlay
                theme={chapterTheme ?? null}
                onUpdateTheme={onUpdateChapterTheme}
                xy={xy}
                dim={dim}
                pxPerInch={PX_PER_INCH * zoom}
                slideOriginX={slideOrigin.x}
                slideOriginY={slideOrigin.y}
                docElements={displayDoc.elements}
                suppressTimer={Boolean(docState.doc.meta?.managedLayout) && managedLayoutHasTimerBinding(docState.doc)}
                selectedId={docState.selectionId}
                onSelectId={(id) => docState.setSelection(id)}
                isEditingTextId={editingTextId}
                onStartEditingText={(id) => setEditingTextId(id)}
              />
            ) : null}

            {/* Document elements (z-order = array order) */}
            {displayDoc.elements.map((el) => (
              <ElementShape
                key={el.id}
                element={el}
                chapterId={chapterId}
                xy={xy}
                dim={dim}
                zoom={zoom}
                interactive={!isCreating}
                selected={docState.selectionId === el.id}
                isEditingText={editingTextId === el.id}
                onSelect={() => docState.setSelection(el.id)}
                onStartEditing={() => setEditingTextId(el.id)}
                onDragMove={handleDragMove}
                onDrag={(partial) => docState.updateElementInteractive(el.id, managedCanvas.toBaseElementPartial(partial))}
                onDragEnd={() => docState.commitInteractive()}
                onTransformEnd={(partial) => {
                  docState.updateElementInteractive(el.id, managedCanvas.toBaseElementPartial(partial));
                  docState.commitInteractive();
                }}
                registerRef={(node) => {
                  if (node) elementRefs.current.set(el.id, node);
                  else elementRefs.current.delete(el.id);
                }}
                slideOriginX={slideOrigin.x}
                slideOriginY={slideOrigin.y}
                pxPerInch={PX_PER_INCH * zoom}
                contentBounds={managedCanvas.contentBounds}
                enforceContentBounds={managedCanvas.enforceContentBounds}
                onPlayVideo={(url, name) => setVideoLightbox({ url, name })}
              />
            ))}

            {/* Slots overlay */}
            {displayDoc.slots.map((slot) => (
              <SlotOverlay
                key={slot.id}
                slot={slot}
                doc={displayDoc}
                xy={xy}
                dim={dim}
                theme={theme}
                interactive={!isCreating}
                isEditingText={editingTextId === slot.id}
                onSelect={() => docState.setSelection(slot.id)}
                onStartEditing={() => setEditingTextId(slot.id)}
                onDragMove={handleDragMove}
                onDrag={(partial) => docState.updateSlotInteractive(slot.id, managedCanvas.toBaseSlotPartial(partial))}
                onDragEnd={() => docState.commitInteractive()}
                onTransformEnd={(partial) => {
                  docState.updateSlotInteractive(slot.id, managedCanvas.toBaseSlotPartial(partial));
                  docState.commitInteractive();
                }}
                onDelete={() => {
                  docState.removeSlot(slot.id);
                  docState.setSelection(null);
                }}
                registerRef={(node) => {
                  if (node) elementRefs.current.set(slot.id, node);
                  else elementRefs.current.delete(slot.id);
                }}
                selected={docState.selectionId === slot.id}
                pxPerInch={PX_PER_INCH * zoom}
                slideOriginX={slideOrigin.x}
                slideOriginY={slideOrigin.y}
                previewCount={previewCount}
                contentBounds={managedCanvas.contentBounds}
              />
            ))}

            {/* Drag-to-create preview */}
            {pendingDrag ? (
              <CreationPreview
                tool={activeTool}
                start={pendingDrag.start}
                current={pendingDrag.current}
                xy={xy}
                dim={dim}
                theme={theme}
              />
            ) : null}

            <Transformer
              ref={trRef}
              rotateEnabled={false}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 8 || newBox.height < 8) return oldBox;

                const minX = slideOrigin.x + managedCanvas.contentBounds.x * PX_PER_INCH * zoom;
                const minY = slideOrigin.y + managedCanvas.contentBounds.y * PX_PER_INCH * zoom;
                const maxX = minX + managedCanvas.contentBounds.w * PX_PER_INCH * zoom;
                const maxY = minY + managedCanvas.contentBounds.h * PX_PER_INCH * zoom;

                if (
                  newBox.x < minX - 0.5 ||
                  newBox.y < minY - 0.5 ||
                  newBox.x + newBox.width > maxX + 0.5 ||
                  newBox.y + newBox.height > maxY + 0.5
                ) {
                  toast.error("Elements must stay inside the slide canvas", {
                    id: "canvas-bound-warning",
                  });
                  return oldBox;
                }
                return newBox;
              }}
            />
          </Layer>
        </Stage>
      )}

      {/* Quick Slide Insert Bar (PowerPoint Top Bar) */}
      <SlideQuickInsertBar
        onAddText={handleAddText}
        onAddImage={handleAddImage}
        onAddShape={handleAddShape}
        canUndo={docState.canUndo}
        canRedo={docState.canRedo}
        onUndo={docState.undo}
        onRedo={docState.redo}
        chapterId={chapterId}
        theme={theme}
      />

      {/* Direct On-Canvas Text Editing HTML Textarea Overlay */}
      {editingTarget ? (
        <InlineTextOverlay
          target={editingTarget}
          xy={xy}
          dim={dim}
          zoom={zoom}
          docState={docState}
          toBaseElementPartial={managedCanvas.toBaseElementPartial}
          toBaseSlotPartial={managedCanvas.toBaseSlotPartial}
          onClose={() => {
            setEditingTextId(null);
            setInitialTypedChar(null);
          }}
          onUpdateChapterTheme={onUpdateChapterTheme}
          initialTypedChar={initialTypedChar}
        />
      ) : null}

      {/* Floating Selection Toolbar (PowerPoint Mini Toolbar) */}
      {docState.selectionId && !editingTextId && (
        <FloatingSelectionToolbar
          selectionId={docState.selectionId}
          elements={displayDoc.elements}
          slots={displayDoc.slots}
          chapterTheme={chapterTheme ?? null}
          xy={xy}
          dim={dim}
          zoom={zoom}
          viewport={viewport}
          onUpdateElement={(id, partial) => docState.updateElement(id, managedCanvas.toBaseElementPartial(partial))}
          onRemoveElement={(id) => {
            docState.removeElement(id);
            docState.setSelection(null);
          }}
          onUpdateSlot={(id, partial) => docState.updateSlot(id, managedCanvas.toBaseSlotPartial(partial))}
          onRemoveSlot={(id) => {
            docState.removeSlot(id);
            docState.setSelection(null);
          }}
          onUpdateChapterTheme={onUpdateChapterTheme}
          onStartEditingText={(id) => setEditingTextId(id)}
          chapterId={chapterId}
          theme={theme}
        />
      )}

      <CanvasHud
        zoom={zoom}
        autoFit={autoFit}
        showBrandOverlay={showBrandOverlay && !managedCanvas.suppressChapterChrome}
        onToggleBrandOverlay={managedCanvas.suppressChapterChrome ? undefined : () => setShowBrandOverlay((v) => !v)}
      />

      {managedCanvas.error ? (
        <div role="alert" className="absolute left-4 top-4 max-w-md rounded-md border border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-950 shadow">
          {managedCanvas.error}
        </div>
      ) : null}

      {videoLightbox ? (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/80"
          onClick={() => setVideoLightbox(null)}
        >
          <div
            className="relative max-h-[85vh] max-w-[85vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setVideoLightbox(null)}
              className="absolute -top-10 right-0 text-sm text-white/80 hover:text-white"
            >
              Close ✕
            </button>
            <video
              src={videoLightbox.url}
              controls
              autoPlay
              className="max-h-[85vh] max-w-[85vw] rounded-lg bg-black"
            />
            <div className="mt-2 text-center text-xs text-white/70">{videoLightbox.name}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function InlineTextOverlay({
  target,
  xy,
  dim,
  zoom,
  docState,
  toBaseElementPartial,
  toBaseSlotPartial,
  onClose,
  onUpdateChapterTheme,
  initialTypedChar,
}: {
  target:
    | { kind: "element"; target: Extract<LayoutElement, { type: "text" }> }
    | { kind: "slot"; target: Extract<LayoutSlot, { kind: "title" | "subtitle" | "body" }> }
    | {
        kind: "brand-header";
        text: string;
        bbox: { x: number; y: number; w: number; h: number };
        font: LayoutFontSpec;
        align: "left" | "center" | "right";
      }
    | {
        kind: "brand-footer";
        text: string;
        bbox: { x: number; y: number; w: number; h: number };
        font: LayoutFontSpec;
        align: "left" | "center" | "right";
      };
  xy: XYFn;
  dim: DimFn;
  zoom: number;
  docState: LayoutDocumentState;
  toBaseElementPartial: (partial: Partial<LayoutElement>) => Partial<LayoutElement>;
  toBaseSlotPartial: (partial: Partial<LayoutSlot>) => Partial<LayoutSlot>;
  onClose: () => void;
  onUpdateChapterTheme?: (patch: Partial<ChapterThemeData>) => void;
  initialTypedChar?: string | null;
}) {
  const baseText =
    target.kind === "element"
      ? target.target.text
      : target.kind === "slot"
      ? (target.target as { text?: string }).text ?? resolveSlotPreviewText(target.target)
      : target.text;

  const initialText = initialTypedChar
    ? (baseText.startsWith("Click to add") || baseText.startsWith("Header") ? initialTypedChar : baseText + initialTypedChar)
    : baseText;

  const font: LayoutFontSpec =
    target.kind === "element"
      ? target.target.font
      : target.kind === "slot"
      ? target.target.defaultFont ?? { family: "Calibri", size: 24, weight: 400, color: "#0F172A" }
      : target.font;

  const align =
    target.kind === "element"
      ? target.target.align ?? "left"
      : target.kind === "slot"
      ? (target.target as { align?: "left" | "center" | "right" }).align ?? "left"
      : target.align;

  const verticalAlign =
    target.kind === "element"
      ? target.target.verticalAlign ?? "top"
      : target.kind === "slot"
      ? (target.target as { verticalAlign?: "top" | "middle" | "bottom" }).verticalAlign ?? "top"
      : "middle";

  const bbox = target.kind === "element" || target.kind === "slot" ? target.target.bbox : target.bbox;

  const [text, setText] = useState(initialText);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.focus();
      if (!initialTypedChar && (initialText.startsWith("Click to add") || initialText.startsWith("Header"))) {
        textareaRef.current.select();
      } else {
        textareaRef.current.setSelectionRange(initialText.length, initialText.length);
      }
    }
  }, [initialTypedChar, initialText]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setText(val);
    if (target.kind === "element") {
      docState.updateElementInteractive(target.target.id, toBaseElementPartial({ text: val }));
    } else if (target.kind === "slot") {
      docState.updateSlotInteractive(target.target.id, toBaseSlotPartial({ text: val } as Partial<LayoutSlot>));
    } else if (target.kind === "brand-header") {
      onUpdateChapterTheme?.({ headerText: val });
    } else if (target.kind === "brand-footer") {
      onUpdateChapterTheme?.({ footerText: val });
    }
  };

  const handleBlur = () => {
    if (target.kind === "element") {
      docState.updateElementInteractive(target.target.id, toBaseElementPartial({ text }));
      docState.commitInteractive();
    } else if (target.kind === "slot") {
      docState.updateSlotInteractive(target.target.id, toBaseSlotPartial({ text } as Partial<LayoutSlot>));
      docState.commitInteractive();
    } else if (target.kind === "brand-header") {
      onUpdateChapterTheme?.({ headerText: text });
    } else if (target.kind === "brand-footer") {
      onUpdateChapterTheme?.({ footerText: text });
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleBlur();
    }
  };

  const { x, y } = xy(bbox.x, bbox.y);
  const w = dim(bbox.w);
  const h = dim(bbox.h);
  const fontSizePx = font.size * zoom * (PX_PER_INCH_TO_PT / 1);

  // Compute padding to handle verticalAlign: "middle" or "bottom"
  let paddingTop = 0;
  if (verticalAlign === "middle") {
    paddingTop = Math.max(0, (h - fontSizePx * 1.2) / 2);
  } else if (verticalAlign === "bottom") {
    paddingTop = Math.max(0, h - fontSizePx * 1.2);
  }

  return (
    <textarea
      ref={textareaRef}
      value={text}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        fontFamily: font.family,
        fontSize: `${fontSizePx}px`,
        fontWeight: font.weight,
        fontStyle: font.italic ? "italic" : "normal",
        color: font.color ?? "inherit",
        textAlign: align,
        background: "rgba(255, 255, 255, 0.95)",
        border: "2px solid var(--accent, #0284c7)",
        borderRadius: 4,
        boxShadow: "0 0 0 3px rgba(2, 132, 199, 0.25)",
        outline: "none",
        resize: "none",
        overflow: "hidden",
        zIndex: 200,
        paddingLeft: 6,
        paddingRight: 6,
        paddingTop: `${paddingTop}px`,
        boxSizing: "border-box",
        margin: 0,
        lineHeight: 1.2,
        cursor: "text",
        caretColor: font.color ?? "#0284c7",
      }}
    />
  );
}

// ── Element rendering ──────────────────────────────────────────────────────

type XYFn = (xIn: number, yIn: number) => { x: number; y: number };
type DimFn = (n: number) => number;

function ElementShape({
  element,
  chapterId,
  xy,
  dim,
  zoom,
  interactive,
  selected,
  isEditingText,
  onSelect,
  onStartEditing,
  onDragMove,
  onDrag,
  onDragEnd,
  onTransformEnd,
  registerRef,
  slideOriginX,
  slideOriginY,
  pxPerInch,
  contentBounds,
  enforceContentBounds,
  onPlayVideo,
}: {
  element: LayoutElement;
  chapterId?: string | null;
  xy: XYFn;
  dim: DimFn;
  zoom: number;
  interactive: boolean;
  selected?: boolean;
  isEditingText?: boolean;
  onSelect: () => void;
  onStartEditing?: () => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDrag: (partial: Partial<LayoutElement>) => void;
  onDragEnd: () => void;
  onTransformEnd: (partial: Partial<LayoutElement>) => void;
  registerRef: (node: Konva.Node | null) => void;
  slideOriginX: number;
  slideOriginY: number;
  pxPerInch: number;
  contentBounds: LayoutBBox;
  enforceContentBounds: boolean;
  onPlayVideo?: (url: string, name: string) => void;
}) {
  const dragEndHandler = (e: Konva.KonvaEventObject<DragEvent>) => {
    if (element.type === "line" || element.type === "arrow" || !("bbox" in element)) return;
    const node = (e.currentTarget || e.target) as Konva.Node;
    const xIn = (node.x() - slideOriginX) / pxPerInch;
    const yIn = (node.y() - slideOriginY) / pxPerInch;
    const clampedX = enforceContentBounds
      ? Math.max(contentBounds.x, Math.min(contentBounds.x + Math.max(0, contentBounds.w - element.bbox.w), xIn))
      : Math.max(-0.5, Math.min(SLIDE_W_INCHES - 0.2, xIn));
    const clampedY = enforceContentBounds
      ? Math.max(contentBounds.y, Math.min(contentBounds.y + Math.max(0, contentBounds.h - element.bbox.h), yIn))
      : Math.max(-0.5, Math.min(SLIDE_H_INCHES - 0.2, yIn));
    onDrag({ bbox: { ...element.bbox, x: clampedX, y: clampedY } } as Partial<LayoutElement>);
    onDragEnd();
  };

  const transformHandler = (node: Konva.Node) => {
    if (element.type === "line" || element.type === "arrow" || !("bbox" in element)) return;
    const sx = node.scaleX();
    const sy = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);
    const newW = (node.width() * sx) / pxPerInch;
    const newH = (node.height() * sy) / pxPerInch;
    const xIn = (node.x() - slideOriginX) / pxPerInch;
    const yIn = (node.y() - slideOriginY) / pxPerInch;
    onTransformEnd({
      bbox: { x: xIn, y: yIn, w: Math.max(0.05, newW), h: Math.max(0.05, newH) },
    } as Partial<LayoutElement>);
  };

  switch (element.type) {
    case "rect": {
      const { x, y } = xy(element.bbox.x, element.bbox.y);
      return (
        <Rect
          ref={(n) => registerRef(n)}
          x={x}
          y={y}
          width={dim(element.bbox.w)}
          height={dim(element.bbox.h)}
          fill={element.fill.type === "solid" ? element.fill.color : element.fill.from}
          stroke={element.stroke?.color}
          strokeWidth={element.stroke?.width ? element.stroke.width * zoom : undefined}
          cornerRadius={element.cornerRadius ? element.cornerRadius * pxPerInch : 0}
          rotation={element.rotation ?? 0}
          opacity={element.opacity ?? 1}
          listening={interactive}
          draggable={interactive}
          onMouseDown={() => {
            onSelect();
          }}
          onDragMove={onDragMove}
          onDragEnd={dragEndHandler}
          onTransformEnd={(e) => transformHandler(e.target)}
          onMouseEnter={(e) => {
            const stage = e.target.getStage();
            if (stage && interactive) stage.container().style.cursor = "move";
          }}
          onMouseLeave={(e) => {
            const stage = e.target.getStage();
            if (stage) stage.container().style.cursor = "default";
          }}
        />
      );
    }
    case "ellipse": {
      const { x, y } = xy(element.bbox.x, element.bbox.y);
      return (
        <Ellipse
          ref={(n) => registerRef(n)}
          x={x + dim(element.bbox.w) / 2}
          y={y + dim(element.bbox.h) / 2}
          radiusX={dim(element.bbox.w) / 2}
          radiusY={dim(element.bbox.h) / 2}
          fill={element.fill.type === "solid" ? element.fill.color : element.fill.from}
          stroke={element.stroke?.color}
          strokeWidth={element.stroke?.width ? element.stroke.width * zoom : undefined}
          rotation={element.rotation ?? 0}
          listening={interactive}
          draggable={interactive}
          onMouseDown={() => {
            onSelect();
          }}
          onDragMove={onDragMove}
          onDragEnd={(e) => {
            const node = (e.currentTarget || e.target) as Konva.Node;
            const xIn = (node.x() - dim(element.bbox.w) / 2 - slideOriginX) / pxPerInch;
            const yIn = (node.y() - dim(element.bbox.h) / 2 - slideOriginY) / pxPerInch;
            const clampedX = enforceContentBounds
              ? Math.max(contentBounds.x, Math.min(contentBounds.x + Math.max(0, contentBounds.w - element.bbox.w), xIn))
              : Math.max(-0.5, Math.min(SLIDE_W_INCHES - 0.2, xIn));
            const clampedY = enforceContentBounds
              ? Math.max(contentBounds.y, Math.min(contentBounds.y + Math.max(0, contentBounds.h - element.bbox.h), yIn))
              : Math.max(-0.5, Math.min(SLIDE_H_INCHES - 0.2, yIn));
            onDrag({ bbox: { ...element.bbox, x: clampedX, y: clampedY } } as Partial<LayoutElement>);
            onDragEnd();
          }}
          onTransformEnd={(e) => transformHandler(e.target)}
          onMouseEnter={(e) => {
            const stage = e.target.getStage();
            if (stage && interactive) stage.container().style.cursor = "move";
          }}
          onMouseLeave={(e) => {
            const stage = e.target.getStage();
            if (stage) stage.container().style.cursor = "default";
          }}
        />
      );
    }
    case "text": {
      const { x, y } = xy(element.bbox.x, element.bbox.y);
      const isEmpty = !element.text.trim();
      const w = dim(element.bbox.w);
      const h = dim(element.bbox.h);
      const isPptxLauncher =
        element.text.toLowerCase().includes(".ppt") || element.text.toLowerCase().includes("click to open");

      const handlePptClick = async () => {
        const cleanName = element.text.replace(/^▶?\s*Click to open\s*/i, "").trim();
        if (!chapterId) {
          toast.error("Select a chapter before opening a PowerPoint presentation");
          return;
        }
        try {
          const res = await fetch(
            `/api/uploads/layout-asset?chapterId=${encodeURIComponent(chapterId)}`,
          );
          if (res.ok) {
            const data = await res.json();
            const found = data.assets?.find(
              (a: { originalName?: string; url?: string }) =>
                a.originalName === cleanName ||
                (a.originalName && a.originalName.toLowerCase().includes(cleanName.toLowerCase())) ||
                (cleanName && cleanName.toLowerCase().includes(a.originalName?.toLowerCase() || ""))
            );
            if (found?.url) {
              window.open(found.url, "_blank");
              toast.success(`Opening ${found.originalName || "PowerPoint presentation"}…`);
              return;
            }
          }
          toast.error("PowerPoint presentation file not found in uploads");
        } catch {
          toast.error("Failed to open PowerPoint file");
        }
      };

      return (
        <Group
          ref={(n) => registerRef(n)}
          x={x}
          y={y}
          listening={interactive}
          draggable={interactive && !isEditingText}
          onMouseDown={() => {
            if (isPptxLauncher) {
              onSelect();
              void handlePptClick();
              return;
            }
            onSelect();
          }}
          onDblClick={() => {
            if (isPptxLauncher) {
              void handlePptClick();
            } else {
              onStartEditing?.();
            }
          }}
          onDragMove={onDragMove}
          onDragEnd={dragEndHandler}
          onTransformEnd={(e) => transformHandler(e.target)}
          onMouseEnter={(e) => {
            const stage = e.target.getStage();
            if (stage && interactive && !isEditingText) stage.container().style.cursor = "move";
          }}
          onMouseLeave={(e) => {
            const stage = e.target.getStage();
            if (stage) stage.container().style.cursor = "default";
          }}
        >
          <Rect
            width={w}
            height={h}
            fill="rgba(0,0,0,0.001)"
            listening={interactive}
          />
          {isEmpty ? (
            <Rect
              width={w}
              height={h}
              stroke="rgba(148,163,184,0.6)"
              strokeWidth={1}
              dash={[4, 4]}
              listening={false}
            />
          ) : null}
          <Text
            width={w}
            height={h}
            text={isEditingText ? "" : (isEmpty ? "Click to add text" : element.text)}
            opacity={isEmpty && !isEditingText ? 0.45 : 1}
            fontFamily={element.font.family}
            fontSize={element.font.size * zoom * (PX_PER_INCH_TO_PT / 1)}
            fontStyle={`${element.font.italic ? "italic" : "normal"} ${element.font.weight >= 600 ? "bold" : "normal"}`}
            fill={element.font.color}
            align={element.align}
            verticalAlign={element.verticalAlign}
            listening={interactive}
          />
        </Group>
      );
    }
    case "line": {
      const from = xy(element.from.x, element.from.y);
      const to = xy(element.to.x, element.to.y);
      return (
        <Line
          ref={(n) => registerRef(n)}
          points={[from.x, from.y, to.x, to.y]}
          stroke={element.stroke.color}
          strokeWidth={element.stroke.width * zoom}
          listening={interactive}
          onMouseDown={(e) => {
            e.cancelBubble = true;
            onSelect();
          }}
        />
      );
    }
    case "image": {
      const imgEl = element;
      const { x, y } = xy(imgEl.bbox.x, imgEl.bbox.y);
      return (
        <ImageElementShape
          x={x}
          y={y}
          width={dim(imgEl.bbox.w)}
          height={dim(imgEl.bbox.h)}
          assetId={imgEl.assetId}
          opacity={imgEl.opacity ?? 1}
          rotation={imgEl.rotation ?? 0}
          interactive={interactive}
          onSelect={onSelect}
          onDragMove={onDragMove}
          onDragEnd={dragEndHandler}
          onTransformEnd={(e) => transformHandler(e.target)}
          registerRef={registerRef}
          onPlayVideo={onPlayVideo}
        />
      );
    }
    case "table": {
      const tblEl = element;
      const { x, y } = xy(tblEl.bbox.x, tblEl.bbox.y);
      const w = dim(tblEl.bbox.w);
      const h = dim(tblEl.bbox.h);
      const rows = tblEl.rows || tblEl.cells.length || 1;
      const cols = tblEl.cols || (tblEl.cells[0]?.length ?? 1);
      const colWidthsPx = tblEl.colWidths
        ? tblEl.colWidths.map((cw) => dim(cw))
        : Array(cols).fill(w / cols);
      const rowHeightsPx = tblEl.rowHeights
        ? tblEl.rowHeights.map((rh) => dim(rh))
        : Array(rows).fill(h / rows);

      return (
        <Group
          ref={(n) => registerRef(n)}
          x={x}
          y={y}
          draggable={interactive}
          listening={interactive}
          onMouseDown={() => {
            onSelect();
          }}
          onDragMove={onDragMove}
          onDragEnd={dragEndHandler}
          onTransformEnd={(e) => transformHandler(e.target)}
          onMouseEnter={(e) => {
            const stage = e.target.getStage();
            if (stage && interactive) stage.container().style.cursor = "move";
          }}
          onMouseLeave={(e) => {
            const stage = e.target.getStage();
            if (stage) stage.container().style.cursor = "default";
          }}
        >
          <Rect
            width={w}
            height={h}
            stroke={tblEl.borderColor || "#CBD5E1"}
            strokeWidth={tblEl.borderWidth || 1}
          />
          {tblEl.cells.map((row, rIdx) => {
            let cellY = 0;
            for (let r = 0; r < rIdx; r++) cellY += rowHeightsPx[r] || h / rows;
            const cellH = rowHeightsPx[rIdx] || h / rows;

            return row.map((cell, cIdx) => {
              let cellX = 0;
              for (let c = 0; c < cIdx; c++) cellX += colWidthsPx[c] || w / cols;
              const cellW = colWidthsPx[cIdx] || w / cols;

              return (
                <Group key={`tbl-cell-${rIdx}-${cIdx}`} x={cellX} y={cellY}>
                  <Rect
                    width={cellW}
                    height={cellH}
                    fill={cell.fill?.type === "solid" ? cell.fill.color : "#FFFFFF"}
                    stroke={tblEl.borderColor || "#E2E8F0"}
                    strokeWidth={0.5}
                  />
                  <Text
                    x={8}
                    y={cellH / 2 - 8}
                    width={cellW - 16}
                    height={cellH}
                    text={cell.text}
                    fontFamily={cell.font?.family || "Calibri"}
                    fontSize={(cell.font?.size || 14) * zoom}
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
    case "media": {
      const medEl = element;
      const { x, y } = xy(medEl.bbox.x, medEl.bbox.y);
      const w = dim(medEl.bbox.w);
      const h = dim(medEl.bbox.h);
      const label = medEl.durationSeconds ? `${medEl.durationSeconds}s Timer` : "Media / Video";

      return (
        <Group
          ref={(n) => registerRef(n)}
          x={x}
          y={y}
          draggable={interactive}
          listening={interactive}
          onMouseDown={() => {
            onSelect();
          }}
          onDragMove={onDragMove}
          onDragEnd={dragEndHandler}
          onTransformEnd={(e) => transformHandler(e.target)}
          onMouseEnter={(e) => {
            const stage = e.target.getStage();
            if (stage && interactive) stage.container().style.cursor = "move";
          }}
          onMouseLeave={(e) => {
            const stage = e.target.getStage();
            if (stage) stage.container().style.cursor = "default";
          }}
        >
          <Rect width={w} height={h} fill="#1E293B" stroke="#C8102E" strokeWidth={2} cornerRadius={6} />
          <Rect x={w / 2 - 16} y={h / 2 - 20} width={32} height={24} fill="#C8102E" cornerRadius={4} />
          <Text
            x={0}
            y={h / 2 + 8}
            width={w}
            text={label}
            fontFamily="Calibri"
            fontSize={12 * zoom}
            fontStyle="bold"
            fill="#FFFFFF"
            align="center"
            listening={false}
          />
        </Group>
      );
    }
    default: {
      const anyEl = element as {
        bbox?: { x: number; y: number; w: number; h: number };
        assetId?: string;
        opacity?: number;
        rotation?: number;
      };
      if (anyEl && anyEl.bbox) {
        const { x, y } = xy(anyEl.bbox.x, anyEl.bbox.y);
        return (
          <ImageElementShape
            x={x}
            y={y}
            width={dim(anyEl.bbox.w)}
            height={dim(anyEl.bbox.h)}
            assetId={anyEl.assetId || ""}
            opacity={anyEl.opacity ?? 1}
            rotation={anyEl.rotation ?? 0}
            interactive={interactive}
            onSelect={onSelect}
            onDragMove={onDragMove}
            onDragEnd={dragEndHandler}
            onTransformEnd={(e) => transformHandler(e.target)}
            registerRef={registerRef}
            onPlayVideo={onPlayVideo}
          />
        );
      }
      return null;
    }
  }
}

function ImageElementShape({
  x,
  y,
  width,
  height,
  assetId,
  opacity,
  rotation,
  interactive,
  onSelect,
  onDragMove,
  onDragEnd,
  onTransformEnd,
  registerRef,
  dragBoundFunc,
  onPlayVideo,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  assetId: string;
  opacity: number;
  rotation: number;
  interactive: boolean;
  onSelect: () => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd?: (e: Konva.KonvaEventObject<Event>) => void;
  registerRef: (node: Konva.Node | null) => void;
  dragBoundFunc?: (pos: { x: number; y: number }) => { x: number; y: number };
  onPlayVideo?: (url: string, name: string) => void;
}) {
  const { assets } = useChapterAssets();
  const url = useResolvedAssetUrl(assetId);
  const img = useAssetImage(assetId);

  const assetRecord = useMemo(() => {
    if (!assetId) return null;
    return assets.find(
      (a) =>
        a.id === assetId ||
        a.filename === assetId ||
        a.url === assetId ||
        a.originalName === assetId ||
        (a.filename && assetId.includes(a.filename)) ||
        (a.id && assetId.includes(a.id))
    );
  }, [assets, assetId]);

  const mime = (assetRecord?.mimeType || "").toLowerCase();
  const filename = (assetRecord?.filename || assetId || "").toLowerCase();
  const origName = assetRecord?.originalName || assetId || "";

  const isVideo =
    mime.startsWith("video/") ||
    filename.endsWith(".mp4") ||
    filename.endsWith(".webm") ||
    filename.endsWith(".mov") ||
    origName.endsWith(".mp4") ||
    origName.endsWith(".webm") ||
    origName.endsWith(".mov") ||
    assetId.endsWith(".mp4") ||
    assetId.endsWith(".webm") ||
    assetId.endsWith(".mov") ||
    (url && /\.(mp4|webm|mov)(\?|$)/i.test(url));

  const isPptx =
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    filename.endsWith(".pptx") ||
    filename.endsWith(".ppt") ||
    origName.endsWith(".pptx") ||
    origName.endsWith(".ppt") ||
    assetId.endsWith(".pptx") ||
    assetId.endsWith(".ppt") ||
    (url && /\.(pptx|ppt)(\?|$)/i.test(url));

  const handleMouseDown = () => {
    onSelect();
  };

  const handleMouseEnter = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = e.target.getStage();
    if (stage && interactive) stage.container().style.cursor = "move";
  };

  const handleMouseLeave = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = e.target.getStage();
    if (stage) stage.container().style.cursor = "default";
  };

  const handleOpenMedia = () => {
    if (url) {
      window.open(url, "_blank");
      toast.success(`Opening ${origName}…`);
    } else {
      toast.error("Media file URL not found");
    }
  };

  const handlePlayVideo = () => {
    if (!url) {
      toast.error("Video file URL not found");
      return;
    }
    if (onPlayVideo) {
      onPlayVideo(url, origName);
    } else {
      handleOpenMedia();
    }
  };

  if (isVideo) {
    const playCircleRadius = Math.max(4, Math.min(22, Math.min(width, height) * 0.22));
    const centerY = height / 2;
    const circleY = height > 40 ? centerY - 6 : centerY;
    return (
      <Group
        x={x}
        y={y}
        ref={(n) => registerRef(n)}
        opacity={opacity}
        rotation={rotation}
        listening={interactive}
        draggable={interactive}
        onMouseDown={handleMouseDown}
        onDblClick={handlePlayVideo}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <Rect
          width={width}
          height={height}
          fill="#0F172A"
          stroke="#3B82F6"
          strokeWidth={1.5}
          cornerRadius={6}
        />
        {/* Mock Video Grid Backdrop */}
        {height > 30 ? (
          <Rect
            x={4}
            y={4}
            width={Math.max(10, width - 8)}
            height={Math.max(10, height - 8)}
            fill="#1E293B"
            cornerRadius={4}
          />
        ) : null}
        {/* Play Button Indicator */}
        <Circle
          x={width / 2}
          y={circleY}
          radius={playCircleRadius}
          fill="#3B82F6"
          opacity={0.9}
        />
        {playCircleRadius >= 8 ? (
          <Text
            x={width / 2 - playCircleRadius}
            y={circleY - playCircleRadius / 2 - 2}
            width={playCircleRadius * 2}
            text="▶"
            fontSize={Math.max(8, playCircleRadius * 1.05)}
            fill="#FFFFFF"
            align="center"
          />
        ) : null}
        {/* Video Filename Footer */}
        {height >= 36 ? (
          <Text
            x={6}
            y={Math.max(4, height - 20)}
            width={Math.max(10, width - 12)}
            text={`🎬 ${origName}`}
            fontFamily="Inter, sans-serif"
            fontSize={Math.min(12, Math.max(8, width * 0.04))}
            fontWeight="bold"
            fill="#F8FAFC"
            align="center"
            ellipsis={true}
            wrap="none"
          />
        ) : null}
      </Group>
    );
  }

  if (isPptx) {
    const centerY = height / 2;
    return (
      <Group
        x={x}
        y={y}
        ref={(n) => registerRef(n)}
        opacity={opacity}
        rotation={rotation}
        listening={interactive}
        draggable={interactive}
        onMouseDown={handleMouseDown}
        onDblClick={handleOpenMedia}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <Rect
          width={width}
          height={height}
          fill="#991B1B"
          stroke="#EF4444"
          strokeWidth={1.5}
          cornerRadius={6}
        />
        <Text
          x={width / 2 - 20}
          y={height > 40 ? centerY - 18 : centerY - 10}
          width={40}
          text="📊"
          fontSize={Math.max(10, Math.min(22, height * 0.35))}
          align="center"
        />
        {height >= 30 ? (
          <Text
            x={6}
            y={height > 40 ? centerY + 6 : centerY + 2}
            width={Math.max(10, width - 12)}
            text={`▶ ${origName}`}
            fontFamily="Inter, sans-serif"
            fontSize={Math.min(12, Math.max(8, width * 0.04))}
            fontWeight="bold"
            fill="#FFFFFF"
            align="center"
            ellipsis={true}
            wrap="none"
          />
        ) : null}
      </Group>
    );
  }

  if (img) {
    return (
      <KonvaImage
        ref={(n) => registerRef(n)}
        x={x}
        y={y}
        width={width}
        height={height}
        image={img}
        opacity={opacity}
        rotation={rotation}
        listening={interactive}
        draggable={interactive}
        onMouseDown={handleMouseDown}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onTransformEnd={onTransformEnd}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      />
    );
  }

  // Placeholder while loading or for unresolved assetIds.
  return (
    <Group
      x={x}
      y={y}
      ref={(n) => registerRef(n)}
      listening={interactive}
      draggable={interactive}
      onMouseDown={handleMouseDown}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onTransformEnd={onTransformEnd}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <Rect
        width={width}
        height={height}
        fill="rgba(148,163,184,0.15)"
        stroke="rgba(148,163,184,0.5)"
        strokeWidth={1}
        dash={[6, 4]}
      />
      <Text
        x={4}
        y={4}
        text={`Asset · ${assetId}`}
        fontFamily="JetBrains Mono"
        fontSize={11}
        fill="rgba(148,163,184,0.8)"
      />
    </Group>
  );
}

function SlideBackground({
  x,
  y,
  w,
  h,
  background,
  theme,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  background: LayoutBackground;
  theme: "dark" | "light";
}) {
  const assetId = background.type === "image" ? background.assetId ?? null : null;
  const img = useAssetImage(assetId);
  const stroke = theme === "dark" ? "#334155" : "#E2E8F0";

  if (background.type === "image" && img) {
    const fit = background.fit ?? "cover";
    const rect = computeBackgroundFitRect(
      fit,
      w,
      h,
      img.naturalWidth || 0,
      img.naturalHeight || 0,
    );
    return (
      <Group listening={false} clipX={x} clipY={y} clipWidth={w} clipHeight={h}>
        <Rect
          x={x}
          y={y}
          width={w}
          height={h}
          fill="#FFFFFF"
          stroke={stroke}
          strokeWidth={1}
          shadowColor="rgba(0,0,0,0.4)"
          shadowBlur={20}
          shadowOpacity={0.3}
        />
        <KonvaImage
          x={x + rect.x}
          y={y + rect.y}
          width={rect.w}
          height={rect.h}
          image={img}
        />
      </Group>
    );
  }

  return (
    <Rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill={background.type === "color" ? background.value : "#FFFFFF"}
      stroke={stroke}
      strokeWidth={1}
      shadowColor="rgba(0,0,0,0.4)"
      shadowBlur={20}
      shadowOpacity={0.3}
      listening={false}
    />
  );
}

// font-pt → editor-canvas px conversion (rough — Konva fontSize is in px).
// PowerPoint uses points (1pt = 1/72"). At 96 dpi: 1pt ≈ 1.333px.
const PX_PER_INCH_TO_PT = 96 / 72; // ≈ 1.333

// ── Slot overlay rendering ─────────────────────────────────────────────────

function SlotOverlay({
  slot,
  doc,
  xy,
  dim,
  theme,
  selected,
  interactive,
  isEditingText,
  onSelect,
  onStartEditing,
  onDragMove,
  onDrag,
  onDragEnd,
  onTransformEnd,
  onDelete,
  registerRef,
  pxPerInch,
  slideOriginX,
  slideOriginY,
  previewCount,
  contentBounds,
}: {
  slot: LayoutSlot;
  doc: MasterLayoutDocument;
  xy: XYFn;
  dim: DimFn;
  theme: "dark" | "light";
  selected: boolean;
  interactive: boolean;
  isEditingText?: boolean;
  onSelect: () => void;
  onStartEditing?: () => void;
  onDragMove?: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDrag: (partial: Partial<LayoutSlot>) => void;
  onDragEnd: () => void;
  onTransformEnd: (partial: Partial<LayoutSlot>) => void;
  onDelete: () => void;
  registerRef: (node: Konva.Node | null) => void;
  pxPerInch: number;
  slideOriginX: number;
  slideOriginY: number;
  previewCount: number;
  contentBounds: LayoutBBox;
}) {
  const accent = theme === "dark" ? "#F97316" : "#EA580C";
  const { x, y } = xy(slot.bbox.x, slot.bbox.y);
  const w = dim(slot.bbox.w);
  const h = dim(slot.bbox.h);

  // When a `names` slot shares the same bbox as a `photo_grid` slot in the
  // same layout, names render *under each photo* (per-photo mock) — the
  // standalone names region has no independent visual band. Drawing its
  // dashed outline + center hint on top of the photos creates clutter and
  // misleads the admin. Render only the small corner label tag instead so
  // the slot stays selectable for typography.
  const isCoLocatedNames =
    slot.kind === "names" &&
    doc.slots.some(
      (s) =>
        s.kind === "photo_grid" &&
        s.bbox.x === slot.bbox.x &&
        s.bbox.y === slot.bbox.y &&
        s.bbox.w === slot.bbox.w &&
        s.bbox.h === slot.bbox.h,
    );

  // Transform handler: convert the Group's scale into a bbox change in
  // inches, then reset the scale (children re-render at their new sizes
  // via the bbox prop on the next render).
  const transformHandler = (node: Konva.Node) => {
    const sx = node.scaleX();
    const sy = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);
    const newW = (slot.bbox.w * sx);
    const newH = (slot.bbox.h * sy);
    const xIn = (node.x() - slideOriginX) / pxPerInch;
    const yIn = (node.y() - slideOriginY) / pxPerInch;
    onTransformEnd({
      bbox: {
        x: xIn,
        y: yIn,
        w: Math.max(0.05, newW),
        h: Math.max(0.05, newH),
      },
    } as Partial<LayoutSlot>);
  };

  // Co-located names slot is non-interactive on the canvas — it would
  // otherwise capture clicks meant for the photo_grid sitting underneath
  // (slots paint in array order; names is rendered on top). Typography
  // editing for the co-located names lands in the photo_grid inspector
  // in MR-2b; for now the factory defaults are sensible.
  const isInteractive = interactive && !isCoLocatedNames;

  // ppt_slot preview: load the PPTX file thumbnail via the preview-pptx-file route.
  const slotKind = slot.kind as string;
  const pptSrc = slotKind === "ppt_slot" && "src" in slot && (slot as unknown as { src?: string }).src
    ? `/api/ppt/preview-pptx-file?src=${encodeURIComponent((slot as unknown as { src: string }).src)}`
    : null;
  const pptImg = useUrlImage(pptSrc);

  const createDragBoundFunc = (itemW: number, itemH: number) => {
    return (pos: { x: number; y: number }) => {
      const minX = slideOriginX + contentBounds.x * pxPerInch;
      const minY = slideOriginY + contentBounds.y * pxPerInch;
      const maxX = minX + Math.max(0, contentBounds.w * pxPerInch - itemW);
      const maxY = minY + Math.max(0, contentBounds.h * pxPerInch - itemH);

      const clampedX = Math.min(maxX, Math.max(minX, pos.x));
      const clampedY = Math.min(maxY, Math.max(minY, pos.y));

      if (pos.x < minX - 0.5 || pos.x > maxX + 0.5 || pos.y < minY - 0.5 || pos.y > maxY + 0.5) {
        toast.error("Elements must stay inside the editable content area", { id: "canvas-bound-warning" });
      }
      return { x: clampedX, y: clampedY };
    };
  };

  return (
    <Group
      ref={(n) => registerRef(isInteractive ? n : null)}
      x={x}
      y={y}
      listening={isInteractive}
      draggable={isInteractive}
      dragBoundFunc={createDragBoundFunc(w, h)}
      onDragMove={onDragMove}
      onMouseDown={() => {
        if (!isInteractive) return;
        onSelect();
      }}
      onDblClick={(e) => {
        if (!isInteractive) return;
        if (slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "body") {
          e.cancelBubble = true;
          onStartEditing?.();
        }
      }}
      onDragEnd={(e) => {
        const xIn = (e.target.x() - slideOriginX) / pxPerInch;
        const yIn = (e.target.y() - slideOriginY) / pxPerInch;
        const maxX = contentBounds.x + Math.max(0, contentBounds.w - slot.bbox.w);
        const maxY = contentBounds.y + Math.max(0, contentBounds.h - slot.bbox.h);
        onDrag({
          bbox: {
            ...slot.bbox,
            x: Math.min(maxX, Math.max(contentBounds.x, xIn)),
            y: Math.min(maxY, Math.max(contentBounds.y, yIn)),
          },
        } as Partial<LayoutSlot>);
        onDragEnd();
      }}
      onTransformEnd={(e) => transformHandler(e.target)}
    >
      <Rect
        width={w}
        height={h}
        fill="rgba(0,0,0,0.001)" /* near-zero opacity makes the rect hit-testable */
        listening={interactive}
      />
      {/* Delete button — only when selected, so the canvas stays clean
          otherwise. Sits just outside the top-right corner. */}
      {selected && !isCoLocatedNames ? (
        <Group
          x={w - 9}
          y={-9}
          onMouseDown={(e) => {
            e.cancelBubble = true;
          }}
          onClick={(e) => {
            e.cancelBubble = true;
            onDelete();
          }}
        >
          <Rect
            width={18}
            height={18}
            cornerRadius={9}
            fill={accent}
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
          <Text
            width={18}
            height={18}
            text="✕"
            fontSize={10}
            align="center"
            verticalAlign="middle"
            fill="#FFFFFF"
            listening={false}
          />
        </Group>
      ) : null}
      {slot.kind === "photo_grid" ? (
        <PhotoGridPreview
          slot={slot}
          doc={doc}
          bboxW={w}
          bboxH={h}
          pxPerInch={pxPerInch}
          accent={accent}
          previewCount={previewCount}
        />
      ) : null}
      {slot.kind === "title" ||
      slot.kind === "subtitle" ||
      slot.kind === "body" ||
      (slot.kind === "names" && !isCoLocatedNames && slot.defaultFont) ? (
        isEditingText ? null : (
          <SlotMockText slot={slot} bboxW={w} bboxH={h} pxPerInch={pxPerInch} />
        )
      ) : null}
      {slot.kind === "names" && !isCoLocatedNames && !slot.defaultFont ? (
        <NamesSlotHint bboxW={w} bboxH={h} accent={accent} />
      ) : null}
      {slotKind === "ppt_slot" ? (
        pptImg ? (
          <KonvaImage image={pptImg} width={w} height={h} listening={false} />
        ) : (
          <MediaSlotPreview bboxW={w} bboxH={h} icon="📊" label="PPT" color="#10B981" />
        )
      ) : null}
      {slotKind === "video_slot" || slotKind === "video" ? (
        <MediaSlotPreview bboxW={w} bboxH={h} icon="🎬" label="Video" color="#3B82F6" />
      ) : null}
    </Group>
  );
}

function MediaSlotPreview({
  bboxW,
  bboxH,
  icon,
  label,
  color,
}: {
  bboxW: number;
  bboxH: number;
  icon: string;
  label: string;
  color: string;
}) {
  const iconSize = Math.min(32, bboxH * 0.25, bboxW * 0.15);
  const labelSize = Math.max(9, iconSize * 0.42);
  return (
    <>
      <Rect width={bboxW} height={bboxH} fill={color} opacity={0.12} listening={false} />
      <Text
        x={0}
        y={bboxH / 2 - iconSize - 4}
        width={bboxW}
        text={icon}
        fontSize={iconSize}
        align="center"
        fill={color}
        opacity={0.65}
        listening={false}
      />
      <Text
        x={0}
        y={bboxH / 2 + 6}
        width={bboxW}
        text={label}
        fontFamily="JetBrains Mono"
        fontSize={labelSize}
        align="center"
        fill={color}
        opacity={0.65}
        listening={false}
      />
    </>
  );
}

function PhotoGridPreview({
  slot,
  doc,
  bboxW,
  bboxH,
  pxPerInch,
  accent,
}: {
  slot: Extract<LayoutSlot, { kind: "photo_grid" }>;
  doc: MasterLayoutDocument;
  bboxW: number;
  bboxH: number;
  pxPerInch: number;
  accent: string;
  previewCount?: number;
}) {
  // Read per-slot photoCount first; fall back strictly to template default or 1 (never global state)
  const slotCount =
    slot.photoCount ??
    (doc.templateKey === "single_person" ||
    doc.templateKey === "side_by_side" ||
    doc.templateKey === "presenter_card" ||
    doc.templateKey === "champion" ||
    doc.templateKey === "sponsor"
      ? 1
      : doc.templateKey === "multi_person"
      ? 8
      : 1);
  const safeCount = Math.max(1, Math.min(8, slotCount));
  // Compute mock photo positions in inches relative to the slot's bbox.
  const placedInches = arrangePhotosInBbox(
    { x: 0, y: 0, w: bboxW / pxPerInch, h: bboxH / pxPerInch },
    safeCount,
    slot.photoShape,
    slot.gap,
  );

  // If the layout has a `names` slot, render per-photo name strips under each
  // photo using the names slot's defaultFont. This mirrors how Python actually
  // renders multi-person slides (per-card text, not one big block) and lets
  // admins see the auto-shrink behavior at design time.
  const namesSlot = doc.slots.find((s) => s.kind === "names");
  const namesFont = namesSlot && namesSlot.kind === "names" ? namesSlot.defaultFont : null;

  return (
    <>
      {placedInches.map((p, i) => {
        const px = p.x * pxPerInch;
        const py = p.y * pxPerInch;
        const pw = p.w * pxPerInch;
        const ph = p.h * pxPerInch;
        return (
          <Group key={i}>
            <PhotoMockShape
              x={px}
              y={py}
              w={pw}
              h={ph}
              shape={slot.photoShape}
              cornerRadius={slot.cornerRadius ?? 0}
              accent={accent}
              borderColor={slot.borderColor}
              borderWidth={slot.borderWidth}
              overrideAssetId={slot.overrideImages?.[i]}
            />
            {namesFont ? (
              <PerPhotoNameMock
                photoX={px}
                photoY={py}
                photoW={pw}
                photoH={ph}
                index={i}
                count={safeCount}
                font={namesFont}
                align={namesSlot && namesSlot.kind === "names" ? namesSlot.align : "center"}
                pxPerInch={pxPerInch}
              />
            ) : null}
          </Group>
        );
      })}
    </>
  );
}

// Mirror of templates_person.py:_add_multi_person_text_block fit ladder.
// Floor at 9pt — at sizes below this the layout itself is broken; admin
// needs to widen the names slot, drop max-per-slide, or set a display-name
// override on the offending member (MemberProfile.displayFirstName/last).
function fitFontPt(text: string, basePt: number, minPt = 9): number {
  if (text.length <= 14) return basePt;
  if (text.length <= 20) return Math.max(minPt, basePt - 2);
  if (text.length <= 28) return Math.max(minPt, basePt - 4);
  if (text.length <= 40) return Math.max(minPt, basePt - 6);
  return minPt;
}

// Mirror of templates_person.py:_multi_person_font_sizes — count-bucketed
// (name_pt, role_pt) defaults. Smaller name_pt at higher counts; role_pt
// trails name_pt by 2-5pt so the role line sits visually under the name.
function multiPersonFontSizes(count: number): { namePt: number; rolePt: number } {
  if (count <= 4) return { namePt: 18, rolePt: 13 };
  if (count <= 6) return { namePt: 15, rolePt: 11 };
  if (count <= 8) return { namePt: 13, rolePt: 11 };
  return { namePt: 12, rolePt: 11 };
}

// Sample cards with varied name + role + company lengths so admins SEE the
// auto-shrink across short/medium/long at design time. Replaced by actual
// chapter members in A2.5+ when we wire to the API.
type MockCard = { name: string; role: string; company: string };
const MOCK_CARDS: ReadonlyArray<MockCard> = [
  { name: "Aanya Mehta", role: "Architect", company: "Practical Architects LLP" },
  { name: "Subramanyam Venkateswaran", role: "VP Membership", company: "Subramanyam Co." },
  { name: "Karthik Rao", role: "Audit Lead", company: "Compact Audit Co." },
  { name: "Priya Shah", role: "President", company: "Shah Insurance" },
  { name: "Ramesh Kumar Industries", role: "Treasurer", company: "Long Member Co. Inc." },
  { name: "Naveen Gupta", role: "Secretary", company: "Gupta Real Estate Solutions" },
  { name: "Divya Iyer", role: "Sgt. at Arms", company: "Iyer Legal" },
  { name: "Arvind Subbu", role: "VP Education", company: "Subbu Wellness" },
  { name: "Meera Pai", role: "Mentor Coordinator", company: "Pai · Industries" },
  { name: "Hemant Kapoor", role: "Visitor Host", company: "Kapoor Logistics" },
];

const PT_TO_PX = 96 / 72; // 1pt = 1.333px at 96dpi

function PerPhotoNameMock({
  photoX,
  photoY,
  photoW,
  photoH,
  index,
  count,
  font,
  align,
  pxPerInch,
}: {
  photoX: number;
  photoY: number;
  photoW: number;
  photoH: number;
  index: number;
  count: number;
  font: LayoutFontSpec;
  align: "left" | "center" | "right";
  pxPerInch: number;
}) {
  const card = MOCK_CARDS[index % MOCK_CARDS.length];
  // Use count-bucketed defaults as the BASE; admin's slot defaultFont can
  // override at the chapter level. For mock we honor admin's override but
  // use the count-bucketed pair to keep name/role typography in proportion.
  const buckets = multiPersonFontSizes(count);
  const baseNamePt = font.size > 0 ? font.size : buckets.namePt;
  const baseRolePt = Math.max(9, baseNamePt - (buckets.namePt - buckets.rolePt));

  // Auto-shrink each line independently against the photo width budget.
  const namePt = fitFontPt(card.name, baseNamePt);
  // Role and company combined on line 2 (mirrors what Python ships).
  const subText = `${card.role} · ${card.company}`;
  const subPt = fitFontPt(subText, baseRolePt);

  // Scale pt → canvas px through pxPerInch so names shrink with the
  // canvas zoom and don't overshoot the row gap below each photo.
  const namePx = (namePt * pxPerInch) / 72;
  const subPx = (subPt * pxPerInch) / 72;
  const TEXT_GAP_IN = 0.1; // matches _MULTI_PERSON_TEXT_GAP in Python
  const ny = photoY + photoH + TEXT_GAP_IN * pxPerInch;
  // Allow names to slightly overflow photo width (mirrors Python's
  // wider text frame than photo). 110% of photo width.
  const textWidth = photoW * 1.1;
  const textX = photoX - photoW * 0.05;

  return (
    <>
      <Text
        x={textX}
        y={ny}
        width={textWidth}
        height={namePx * 1.4}
        text={card.name}
        fontFamily={font.family}
        fontSize={namePx}
        fontStyle={resolveSlotFontStyle(font)}
        fill={font.color}
        align={align}
        verticalAlign="top"
        listening={false}
      />
      <Text
        x={textX}
        y={ny + namePx * 1.2}
        width={textWidth}
        height={subPx * 1.4}
        text={subText}
        fontFamily={font.family}
        fontSize={subPx}
        fill={font.color}
        opacity={0.75}
        align={align}
        verticalAlign="top"
        listening={false}
      />
    </>
  );
}

function NamesSlotHint({
  bboxW,
  bboxH,
  accent,
}: {
  bboxW: number;
  bboxH: number;
  accent: string;
}) {
  // The names slot's bbox defines the y-band where per-photo names sit.
  // We render a hint inside it so admins understand the slot's role.
  return (
    <Text
      x={8}
      y={bboxH / 2 - 7}
      width={bboxW - 16}
      text="Names auto-render under each photo · this slot sets typography"
      fontFamily="JetBrains Mono"
      fontSize={10}
      fill={`${accent}AA`}
      align="center"
      listening={false}
    />
  );
}

function SlotMockText({
  slot,
  bboxW,
  bboxH,
  pxPerInch,
}: {
  slot: Extract<LayoutSlot, { kind: "title" | "subtitle" | "body" | "names" }>;
  bboxW: number;
  bboxH: number;
  pxPerInch: number;
}) {
  const text = resolveSlotPreviewText(slot);
  const font: LayoutFontSpec | undefined =
    slot.kind === "body" || slot.kind === "names" ? slot.defaultFont : slot.defaultFont;
  if (!font) return null;
  const fittedPt = fitFontPt(text, font.size);
  // Convert pt to canvas px through pxPerInch so the mock text scales
  // with the canvas zoom (1pt = 1/72 inch). Without this the title
  // rendered at full 96dpi while the slide chrome was scaled — making
  // "Slide Title" look enormous over the photos at typical zoom.
  const fittedPx = (fittedPt * pxPerInch) / 72;
  return (
    <Text
      x={6}
      y={6}
      width={bboxW - 12}
      height={bboxH - 12}
      text={text}
      fontFamily={font.family}
      fontSize={fittedPx}
      fontStyle={resolveSlotFontStyle(font)}
      fill={font.color}
      align={(slot as { align?: "left" | "center" | "right" }).align ?? (slot.kind === "body" || slot.kind === "names" ? "left" : "center")}
      verticalAlign={resolveSlotVerticalAlign(
        slot as { verticalAlign?: "top" | "middle" | "bottom" },
        slot.kind,
      )}
      listening={false}
      opacity={0.9}
    />
  );
}

function drawShapePath(
  ctx: any,
  shape: PhotoShape,
  x: number,
  y: number,
  w: number,
  h: number,
  cr: number,
) {
  const c = ctx._context || ctx;
  c.beginPath();
  if (shape === "circle") {
    const r = Math.min(w, h) / 2;
    c.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2, false);
  } else if (shape === "hexagon") {
    const points = [
      { x: x + w * 0.25, y: y },
      { x: x + w * 0.75, y: y },
      { x: x + w, y: y + h * 0.5 },
      { x: x + w * 0.75, y: y + h },
      { x: x + w * 0.25, y: y + h },
      { x: x, y: y + h * 0.5 },
    ];
    c.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
  } else if (shape === "octagon") {
    const points = [
      { x: x + w * 0.3, y: y },
      { x: x + w * 0.7, y: y },
      { x: x + w, y: y + h * 0.3 },
      { x: x + w, y: y + h * 0.7 },
      { x: x + w * 0.7, y: y + h },
      { x: x + w * 0.3, y: y + h },
      { x: x, y: y + h * 0.7 },
      { x: x, y: y + h * 0.3 },
    ];
    c.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
  } else if (shape === "diamond") {
    c.moveTo(x + w / 2, y);
    c.lineTo(x + w, y + h / 2);
    c.lineTo(x + w / 2, y + h);
    c.lineTo(x, y + h / 2);
  } else if (shape === "arch") {
    c.moveTo(x, y + h);
    c.lineTo(x, y + h / 2);
    c.arc(x + w / 2, y + h / 2, w / 2, Math.PI, 0, false);
    c.lineTo(x + w, y + h);
  } else if (shape === "star") {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const outerR = Math.min(w, h) / 2;
    const innerR = outerR * 0.4;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
  } else if (cr > 0 && typeof c.roundRect === "function") {
    c.roundRect(x, y, w, h, cr);
  } else {
    c.rect(x, y, w, h);
  }
  c.closePath();
}

function PhotoMockShape({
  x,
  y,
  w,
  h,
  shape,
  cornerRadius = 0,
  accent,
  borderColor,
  borderWidth,
  overrideAssetId,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  shape: PhotoShape;
  cornerRadius?: number;
  accent: string;
  borderColor?: string;
  borderWidth?: number;
  overrideAssetId?: string;
}) {
  const img = useAssetImage(overrideAssetId ?? null);
  const fill = "rgba(148,163,184,0.25)";
  const stroke = borderColor ?? `${accent}99`;
  const strokeW = borderWidth ?? 1;

  let cr = 0;
  if (shape === "pill") cr = Math.min(w, h) / 2;
  else if (shape === "rounded_rect") cr = cornerRadius * (w / Math.max(w, h));

  return (
    <Group>
      {img ? (
        <Group clipFunc={(ctx) => drawShapePath(ctx, shape, x, y, w, h, cr)}>
          <KonvaImage x={x} y={y} width={w} height={h} image={img} />
        </Group>
      ) : (
        <Shape
          sceneFunc={(ctx, shapeNode) => {
            drawShapePath(ctx._context, shape, x, y, w, h, cr);
            ctx.fillStrokeShape(shapeNode);
          }}
          fill={fill}
        />
      )}
      <Shape
        sceneFunc={(ctx, shapeNode) => {
          drawShapePath(ctx._context, shape, x, y, w, h, cr);
          ctx.strokeShape(shapeNode);
        }}
        stroke={stroke}
        strokeWidth={strokeW}
      />
    </Group>
  );
}

// ── HUD ────────────────────────────────────────────────────────────────────

function CanvasHud({
  zoom,
  autoFit,
  showBrandOverlay,
  onToggleBrandOverlay,
}: {
  zoom: number;
  autoFit: boolean;
  showBrandOverlay?: boolean;
  onToggleBrandOverlay?: () => void;
}) {
  return (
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
      {onToggleBrandOverlay ? (
        <button
          onClick={onToggleBrandOverlay}
          style={{
            background: showBrandOverlay ? "rgba(99, 102, 241, 0.15)" : "transparent",
            border: `1px solid ${showBrandOverlay ? "var(--accent, #6366f1)" : "var(--border)"}`,
            color: showBrandOverlay ? "var(--accent, #6366f1)" : "var(--text-secondary)",
            borderRadius: 4,
            padding: "2px 8px",
            fontSize: 11,
            cursor: "pointer",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
          title="Toggle Chapter Logo & Timer Branding Overlay"
        >
          {showBrandOverlay ? "Hide Chapter Branding" : "Show Chapter Branding"}
        </button>
      ) : null}
      <span style={{ opacity: 0.6 }}>•</span>
      <span>{Math.round(zoom * 100)}%</span>
      <span style={{ opacity: 0.6 }}>•</span>
      <span>13.33 × 7.5 in</span>
      <span style={{ opacity: 0.6 }}>•</span>
      <span>{autoFit ? "fit" : "manual"}</span>
    </div>
  );
}

// ── Element creation factory ───────────────────────────────────────────────
//
// Translates a drag rectangle (in slide-inches) into a fresh LayoutElement.
// Single-click drags (zero-size) get a sensible default size. Line tool
// preserves the from→to direction instead of using an axis-aligned bbox.

const MIN_DRAG_INCHES = 0.05;

function makeNewElement(
  tool: EditorTool,
  start: { x: number; y: number },
  current: { x: number; y: number },
): LayoutElement | null {
  const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const x = Math.min(start.x, current.x);
  const y = Math.min(start.y, current.y);
  const w = Math.max(MIN_DRAG_INCHES, Math.abs(dx));
  const h = Math.max(MIN_DRAG_INCHES, Math.abs(dy));

  switch (tool) {
    case "rect":
      return {
        id,
        type: "rect",
        bbox: { x, y, w: w < 0.3 ? 2 : w, h: h < 0.3 ? 1 : h },
        fill: { type: "solid", color: "#C8102E" },
      };
    case "ellipse":
      return {
        id,
        type: "ellipse",
        bbox: { x, y, w: w < 0.3 ? 2 : w, h: h < 0.3 ? 1.5 : h },
        fill: { type: "solid", color: "#22C55E" },
      };
    case "text":
      return {
        id,
        type: "text",
        bbox: { x, y, w: w < 0.3 ? 4 : w, h: h < 0.2 ? 0.8 : h },
        text: "Text",
        font: { family: "Calibri", size: 24, weight: 400, color: "#0F172A" },
        align: "left",
        verticalAlign: "top",
      };
    case "line":
      return {
        id,
        type: "line",
        from: { x: start.x, y: start.y },
        to: { x: current.x, y: current.y },
        stroke: { color: "#0F172A", width: 1 },
      };
    case "arrow":
      return {
        id,
        type: "arrow",
        from: { x: start.x, y: start.y },
        to: { x: current.x, y: current.y },
        stroke: { color: "#C8102E", width: 2 },
      };
    case "table":
      return {
        id,
        type: "table",
        bbox: { x, y, w: w < 1.0 ? 8 : w, h: h < 1.0 ? 3 : h },
        rows: 3,
        cols: 3,
        colWidths: [(w < 1.0 ? 8 : w) * 0.15, (w < 1.0 ? 8 : w) * 0.45, (w < 1.0 ? 8 : w) * 0.4],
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
      };
    case "media":
      return {
        id,
        type: "media",
        bbox: { x, y, w: w < 0.5 ? 1.5 : w, h: h < 0.5 ? 1.5 : h },
        assetId: "countdown_30s_240px_silent.mp4",
        mediaType: "video",
        durationSeconds: 30,
        autoPlay: true,
      };
    case "image":
    case "select":
    default:
      return null;
  }
}

// ── Drag-to-create preview ────────────────────────────────────────────────

function CreationPreview({
  tool,
  start,
  current,
  xy,
  dim,
  theme,
}: {
  tool: EditorTool;
  start: { x: number; y: number };
  current: { x: number; y: number };
  xy: XYFn;
  dim: DimFn;
  theme: "dark" | "light";
}) {
  const accent = theme === "dark" ? "#22C55E" : "#16A34A";
  if (tool === "line") {
    const a = xy(start.x, start.y);
    const b = xy(current.x, current.y);
    return (
      <Line
        points={[a.x, a.y, b.x, b.y]}
        stroke={accent}
        strokeWidth={2}
        dash={[6, 4]}
      />
    );
  }
  const x = Math.min(start.x, current.x);
  const y = Math.min(start.y, current.y);
  const w = Math.abs(current.x - start.x);
  const h = Math.abs(current.y - start.y);
  const { x: px, y: py } = xy(x, y);
  if (tool === "ellipse") {
    return (
      <Ellipse
        x={px + dim(w) / 2}
        y={py + dim(h) / 2}
        radiusX={dim(w) / 2}
        radiusY={dim(h) / 2}
        stroke={accent}
        strokeWidth={2}
        dash={[6, 4]}
      />
    );
  }
  // rect, text, image, select (image/select shouldn't trigger this path).
  return (
    <Rect
      x={px}
      y={py}
      width={dim(w)}
      height={dim(h)}
      stroke={accent}
      strokeWidth={2}
      dash={[6, 4]}
      fillEnabled={false}
    />
  );
}

