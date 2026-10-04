import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  type LayoutBBox,
  type LayoutElement,
  type LayoutPoint,
  type LayoutSlot,
  type MasterLayoutDocument,
} from "@/lib/ppt/master-layout";
import {
  resolveManagedLayoutGeometry,
  type ManagedLayoutThemeGeometry,
} from "@/lib/ppt/managed-layout-geometry";

/** Browser-safe geometry input; canvas callers provide normalized logos and real asset dimensions. */
export type ManagedLayoutCanvasTheme = ManagedLayoutThemeGeometry;

export interface ManagedLayoutCanvasState {
  /** Fitted view-only document. Never pass this to persistence. */
  displayDocument: MasterLayoutDocument;
  contentBounds: LayoutBBox;
  suppressChapterChrome: boolean;
  /** Managed documents keep their editable contents inside resolved bounds; legacy behavior is unchanged. */
  enforceContentBounds: boolean;
  /** Geometry failures are displayed by the canvas while keeping the stored doc editable. */
  error: string | null;
  toBaseElement: <T extends LayoutElement>(element: T) => T;
  toBaseElementPartial: <T extends Partial<LayoutElement>>(partial: T) => T;
  toBaseSlot: <T extends LayoutSlot>(slot: T) => T;
  toBaseSlotPartial: <T extends Partial<LayoutSlot>>(partial: T) => T;
}

type GeometryTransform = {
  source: LayoutBBox;
  target: LayoutBBox;
};

const fullSlideBounds = (): LayoutBBox => ({
  x: 0,
  y: 0,
  w: SLIDE_W_INCHES,
  h: SLIDE_H_INCHES,
});

function sameBounds(a: LayoutBBox, b: LayoutBBox): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function roundInches(value: number): number {
  return Number(value.toFixed(6));
}

function inverseBounds(bounds: LayoutBBox, transform: GeometryTransform): LayoutBBox {
  const { source, target } = transform;
  return {
    x: roundInches(source.x + (bounds.x - target.x) * (source.w / target.w)),
    y: roundInches(source.y + (bounds.y - target.y) * (source.h / target.h)),
    w: roundInches(bounds.w * (source.w / target.w)),
    h: roundInches(bounds.h * (source.h / target.h)),
  };
}

function inversePoint(point: LayoutPoint, transform: GeometryTransform): LayoutPoint {
  const { source, target } = transform;
  return {
    x: roundInches(source.x + (point.x - target.x) * (source.w / target.w)),
    y: roundInches(source.y + (point.y - target.y) * (source.h / target.h)),
  };
}

function inverseElement<T extends LayoutElement>(element: T, transform: GeometryTransform | null): T {
  if (!transform) return element;
  if ("bbox" in element) {
    return { ...element, bbox: inverseBounds(element.bbox, transform) } as T;
  }
  return {
    ...element,
    from: inversePoint(element.from, transform),
    to: inversePoint(element.to, transform),
  } as T;
}

function inverseSlot<T extends LayoutSlot>(slot: T, transform: GeometryTransform | null): T {
  if (!transform) return slot;
  return {
    ...slot,
    bbox: inverseBounds(slot.bbox, transform),
    ...(slot.nativeGeometrySeed
      ? { nativeGeometrySeed: inverseBounds(slot.nativeGeometrySeed, transform) }
      : {}),
  } as T;
}

function inversePartial<T extends object>(partial: T, transform: GeometryTransform | null): T {
  if (!transform) return partial;
  const output = { ...partial } as Record<string, unknown>;
  if (output.bbox && typeof output.bbox === "object") {
    output.bbox = inverseBounds(output.bbox as LayoutBBox, transform);
  }
  if (output.nativeGeometrySeed && typeof output.nativeGeometrySeed === "object") {
    output.nativeGeometrySeed = inverseBounds(output.nativeGeometrySeed as LayoutBBox, transform);
  }
  if (output.from && typeof output.from === "object") {
    output.from = inversePoint(output.from as LayoutPoint, transform);
  }
  if (output.to && typeof output.to === "object") {
    output.to = inversePoint(output.to as LayoutPoint, transform);
  }
  return output as T;
}

/**
 * Managed additions are constrained before their coordinates are mapped back
 * into the stored document. Legacy documents retain their prior canvas
 * allowance, including intentionally off-edge elements.
 */
export function clampCanvasElementToContentBounds<T extends LayoutElement>(
  element: T,
  contentBounds: LayoutBBox,
  enforceContentBounds: boolean,
): T {
  if (!enforceContentBounds || !("bbox" in element)) return element;
  const w = Math.min(element.bbox.w, contentBounds.w);
  const h = Math.min(element.bbox.h, contentBounds.h);
  return {
    ...element,
    bbox: {
      ...element.bbox,
      x: Math.min(contentBounds.x + contentBounds.w - w, Math.max(contentBounds.x, element.bbox.x)),
      y: Math.min(contentBounds.y + contentBounds.h - h, Math.max(contentBounds.y, element.bbox.y)),
      w,
      h,
    },
  } as T;
}

/**
 * Produces the canvas-only fitting of a managed document and inverse mutators.
 * The underlying LayoutDocumentState remains the base document, so selection,
 * history, Save, and Apply never see fitted coordinates or synthetic chrome.
 */
export function createManagedLayoutCanvasState(
  baseDocument: MasterLayoutDocument,
  theme: ManagedLayoutCanvasTheme = {},
): ManagedLayoutCanvasState {
  const enforceContentBounds = Boolean(baseDocument.meta?.managedLayout);
  try {
    const resolved = resolveManagedLayoutGeometry(baseDocument, theme);
    const source = baseDocument.meta?.managedLayout?.contentBounds;
    const transform =
      source &&
      !resolved.suppressChapterChrome &&
      !sameBounds(source, resolved.contentBounds)
        ? { source, target: resolved.contentBounds }
        : null;

    return {
      displayDocument: resolved.document,
      contentBounds: resolved.contentBounds,
      suppressChapterChrome: resolved.suppressChapterChrome,
      enforceContentBounds,
      error: null,
      toBaseElement: (element) => inverseElement(element, transform),
      toBaseElementPartial: (partial) => inversePartial(partial, transform),
      toBaseSlot: (slot) => inverseSlot(slot, transform),
      toBaseSlotPartial: (partial) => inversePartial(partial, transform),
    };
  } catch (error) {
    return {
      displayDocument: baseDocument,
      contentBounds: fullSlideBounds(),
      suppressChapterChrome: false,
      enforceContentBounds,
      error: error instanceof Error ? error.message : "Managed layout geometry could not be resolved",
      toBaseElement: (element) => element,
      toBaseElementPartial: (partial) => partial,
      toBaseSlot: (slot) => slot,
      toBaseSlotPartial: (partial) => partial,
    };
  }
}
