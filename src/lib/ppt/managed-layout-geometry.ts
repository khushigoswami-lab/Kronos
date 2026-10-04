import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  type LayoutBBox,
  type LayoutElement,
  type MasterLayoutDocument,
} from "./master-layout";

/** Normalized chapter logo geometry. Callers can obtain this from normalizeLogos. */
export interface ManagedLayoutLogo {
  assetId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
}

export interface ManagedLayoutAssetDimensions {
  width: number;
  height: number;
}

/** The geometry-only subset of ChapterTheme. It deliberately has no Prisma dependency. */
export interface ManagedLayoutThemeGeometry {
  headerEnabled?: boolean;
  headerHeightIn?: number | null;
  headerText?: string | null;
  footerEnabled?: boolean;
  footerHeightIn?: number | null;
  footerText?: string | null;
  logos?: readonly ManagedLayoutLogo[];
  assetDimensions?: Readonly<Record<string, ManagedLayoutAssetDimensions>>;
}

export interface ManagedLayoutGeometryResult {
  /** A fresh fitted document only for a managed reserved layout; legacy input is returned by reference. */
  document: MasterLayoutDocument;
  /** The actual safe content region after chapter chrome reservations. */
  contentBounds: LayoutBBox;
  /** True means no chapter header, footer, text, or logo may be composed. */
  suppressChapterChrome: boolean;
}

const DEFAULT_HEADER_HEIGHT_IN = 0.6;
const DEFAULT_FOOTER_HEIGHT_IN = 0.4;
const EPSILON = 0.000_001;

const fullSlideBounds = (): LayoutBBox => ({
  x: 0,
  y: 0,
  w: SLIDE_W_INCHES,
  h: SLIDE_H_INCHES,
});

function isSameBounds(a: LayoutBBox, b: LayoutBBox): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

function reserveBand(
  enabled: boolean | undefined,
  text: string | null | undefined,
  height: number | null | undefined,
  fallback: number,
  label: "header" | "footer",
): number {
  if (!enabled && !hasText(text)) return 0;
  const resolved = height ?? fallback;
  if (!Number.isFinite(resolved) || resolved <= 0 || resolved > SLIDE_H_INCHES) {
    throw new Error(`Managed layout cannot reserve the ${label}: use a positive height inside the slide`);
  }
  return resolved;
}

function isInside(inner: LayoutBBox, outer: LayoutBBox): boolean {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    inner.x + inner.w <= outer.x + outer.w + EPSILON &&
    inner.y + inner.h <= outer.y + outer.h + EPSILON
  );
}

function intersects(a: LayoutBBox, b: LayoutBBox): boolean {
  return (
    a.x < b.x + b.w - EPSILON &&
    a.x + a.w > b.x + EPSILON &&
    a.y < b.y + b.h - EPSILON &&
    a.y + a.h > b.y + EPSILON
  );
}

function assertPositiveBounds(bounds: LayoutBBox, label: string): void {
  if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) || !Number.isFinite(bounds.w) || !Number.isFinite(bounds.h) || bounds.w <= 0 || bounds.h <= 0) {
    throw new Error(`Managed layout ${label} must have positive finite dimensions`);
  }
}

function reserveForegroundLogoBounds(
  logos: readonly ManagedLayoutLogo[],
  assetDimensions: Readonly<Record<string, ManagedLayoutAssetDimensions>>,
  initialContentBounds: LayoutBBox,
): LayoutBBox {
  const slide = fullSlideBounds();
  let contentBounds = initialContentBounds;
  for (const logo of logos) {
    const dimensions = assetDimensions[logo.assetId];
    const ratio = dimensions && dimensions.width > 0 && dimensions.height > 0
      ? dimensions.height / dimensions.width
      : 1;
    const logoBounds: LayoutBBox = {
      x: logo.xIn,
      y: logo.yIn,
      w: logo.widthIn,
      h: logo.widthIn * ratio,
    };
    assertPositiveBounds(logoBounds, `logo "${logo.assetId}"`);
    if (!isInside(logoBounds, slide)) {
      throw new Error(`Managed layout logo "${logo.assetId}" must stay inside the slide`);
    }
    if (!intersects(logoBounds, contentBounds)) continue;

    const contentRight = contentBounds.x + contentBounds.w;
    const contentBottom = contentBounds.y + contentBounds.h;
    const logoRight = logoBounds.x + logoBounds.w;
    const logoBottom = logoBounds.y + logoBounds.h;
    if (logoBounds.x <= contentBounds.x + EPSILON) {
      contentBounds = {
        x: logoRight,
        y: contentBounds.y,
        w: contentRight - logoRight,
        h: contentBounds.h,
      };
    } else if (logoRight >= contentRight - EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: contentBounds.y,
        w: logoBounds.x - contentBounds.x,
        h: contentBounds.h,
      };
    } else if (logoBounds.y <= contentBounds.y + EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: logoBottom,
        w: contentBounds.w,
        h: contentBottom - logoBottom,
      };
    } else if (logoBottom >= contentBottom - EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: contentBounds.y,
        w: contentBounds.w,
        h: logoBounds.y - contentBounds.y,
      };
    } else {
      throw new Error(`Managed layout foreground logo overlaps managed content region: "${logo.assetId}"`);
    }
    if (contentBounds.w <= 0 || contentBounds.h <= 0) {
      throw new Error(`Managed layout has no positive content area after foreground logo "${logo.assetId}"`);
    }
  }
  return contentBounds;
}

function assertContentFitsBaseBounds(document: MasterLayoutDocument, baseBounds: LayoutBBox): void {
  const assertBox = (bbox: LayoutBBox, label: string) => {
    assertPositiveBounds(bbox, label);
    if (!isInside(bbox, baseBounds)) {
      throw new Error(`Managed layout ${label} must stay inside its content bounds`);
    }
  };
  for (const element of document.elements) {
    if ("bbox" in element) {
      assertBox(element.bbox, `element "${element.id}"`);
      continue;
    }
    const points = [element.from, element.to];
    if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      throw new Error(`Managed layout element "${element.id}" must use finite points`);
    }
    if (points.some((point) => point.x < baseBounds.x - EPSILON || point.x > baseBounds.x + baseBounds.w + EPSILON || point.y < baseBounds.y - EPSILON || point.y > baseBounds.y + baseBounds.h + EPSILON)) {
      throw new Error(`Managed layout element "${element.id}" must stay inside its content bounds`);
    }
  }
  for (const slot of document.slots) {
    assertBox(slot.bbox, `slot "${slot.id}"`);
    if (slot.nativeGeometrySeed) assertBox(slot.nativeGeometrySeed, `slot "${slot.id}" native geometry`);
  }
}

function fitBounds(bounds: LayoutBBox, source: LayoutBBox, target: LayoutBBox): LayoutBBox {
  const roundInches = (value: number) => Number(value.toFixed(6));
  return {
    x: roundInches(target.x + (bounds.x - source.x) * (target.w / source.w)),
    y: roundInches(target.y + (bounds.y - source.y) * (target.h / source.h)),
    w: roundInches(bounds.w * (target.w / source.w)),
    h: roundInches(bounds.h * (target.h / source.h)),
  };
}

function fitElement(element: LayoutElement, source: LayoutBBox, target: LayoutBBox): LayoutElement {
  if ("bbox" in element) return { ...element, bbox: fitBounds(element.bbox, source, target) };
  const scaleX = target.w / source.w;
  const scaleY = target.h / source.h;
  const roundInches = (value: number) => Number(value.toFixed(6));
  const fitPoint = (point: { x: number; y: number }) => ({
    x: roundInches(target.x + (point.x - source.x) * scaleX),
    y: roundInches(target.y + (point.y - source.y) * scaleY),
  });
  return { ...element, from: fitPoint(element.from), to: fitPoint(element.to) };
}

/**
 * Resolves only an opt-in managed master document. A legacy document is
 * returned untouched by reference. Managed reserved content is fitted from its
 * persisted base region into the current chapter's safe region; font and text
 * frame values are intentionally preserved while all content boxes stay positive.
 */
export function resolveManagedLayoutGeometry(
  document: MasterLayoutDocument,
  theme: ManagedLayoutThemeGeometry = {},
): ManagedLayoutGeometryResult {
  const managed = document.meta?.managedLayout;
  if (!managed) {
    return { document, contentBounds: fullSlideBounds(), suppressChapterChrome: false };
  }

  const sourceBounds = managed.contentBounds;
  assertPositiveBounds(sourceBounds, "content bounds");
  if (!isInside(sourceBounds, fullSlideBounds())) {
    throw new Error("Managed layout content bounds must stay inside the 16:9 slide");
  }

  if (managed.chromeMode === "none") {
    if (!isSameBounds(sourceBounds, fullSlideBounds())) {
      throw new Error("Chrome-free managed layouts must reserve the whole slide");
    }
    return { document, contentBounds: fullSlideBounds(), suppressChapterChrome: true };
  }

  const headerHeight = reserveBand(
    theme.headerEnabled,
    theme.headerText,
    theme.headerHeightIn,
    DEFAULT_HEADER_HEIGHT_IN,
    "header",
  );
  const footerHeight = reserveBand(
    theme.footerEnabled,
    theme.footerText,
    theme.footerHeightIn,
    DEFAULT_FOOTER_HEIGHT_IN,
    "footer",
  );
  const targetBounds: LayoutBBox = {
    x: 0,
    y: headerHeight,
    w: SLIDE_W_INCHES,
    h: SLIDE_H_INCHES - headerHeight - footerHeight,
  };
  if (targetBounds.h <= 0) {
    throw new Error("Managed layout has no positive content area after header/footer reservations");
  }

  const contentBounds = reserveForegroundLogoBounds(
    theme.logos ?? [],
    theme.assetDimensions ?? {},
    targetBounds,
  );
  assertContentFitsBaseBounds(document, sourceBounds);
  if (isSameBounds(sourceBounds, contentBounds)) {
    return { document, contentBounds, suppressChapterChrome: false };
  }

  return {
    document: {
      ...document,
      elements: document.elements.map((element) => fitElement(element, sourceBounds, contentBounds)),
      slots: document.slots.map((slot) => ({
        ...slot,
        bbox: fitBounds(slot.bbox, sourceBounds, contentBounds),
        ...(slot.nativeGeometrySeed
          ? { nativeGeometrySeed: fitBounds(slot.nativeGeometrySeed, sourceBounds, contentBounds) }
          : {}),
      })),
    },
    contentBounds,
    suppressChapterChrome: false,
  };
}
