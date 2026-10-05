import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  type LayoutBBox,
  type LayoutElement,
  type MemberCardGridSlot,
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
  headerAssetId?: string | null;
  headerText?: string | null;
  headerTextXIn?: number | null;
  headerTextYIn?: number | null;
  footerEnabled?: boolean;
  footerHeightIn?: number | null;
  footerAssetId?: string | null;
  footerText?: string | null;
  footerTextXIn?: number | null;
  footerTextYIn?: number | null;
  timerEnabled?: boolean;
  timerXIn?: number | null;
  timerYIn?: number | null;
  timerSizeIn?: number | null;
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
const CHAPTER_TEXT_WIDTH_IN = SLIDE_W_INCHES * 0.6;
const DEFAULT_TIMER_X_IN = 6;
const DEFAULT_TIMER_Y_IN = 3;
const DEFAULT_TIMER_SIZE_IN = 1;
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
  assetId?: string | null,
): number {
  // A band is reserved only when something is drawn in it: chapter text, or an
  // enabled band with an asset or an explicit height. The ChapterTheme flags
  // default to enabled, so an unbranded chapter must not lose 1.0 in of slide.
  const drawsText = hasText(text);
  const drawsBand = Boolean(enabled) && (height != null || Boolean(assetId));
  if (!drawsText && !drawsBand) return 0;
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

type ForegroundReservation = {
  label: string;
  identity: string;
  bounds: LayoutBBox;
};

function reserveForegroundBounds(
  reservations: readonly ForegroundReservation[],
  initialContentBounds: LayoutBBox,
): LayoutBBox {
  const slide = fullSlideBounds();
  let contentBounds = initialContentBounds;
  for (const reservation of reservations) {
    const { bounds, label, identity } = reservation;
    assertPositiveBounds(bounds, `${label} "${identity}"`);
    if (!isInside(bounds, slide)) {
      throw new Error(`Managed layout ${label} "${identity}" must stay inside the slide`);
    }
    if (!intersects(bounds, contentBounds)) continue;

    const contentRight = contentBounds.x + contentBounds.w;
    const contentBottom = contentBounds.y + contentBounds.h;
    const boundsRight = bounds.x + bounds.w;
    const boundsBottom = bounds.y + bounds.h;
    if (bounds.x <= contentBounds.x + EPSILON) {
      contentBounds = {
        x: boundsRight,
        y: contentBounds.y,
        w: contentRight - boundsRight,
        h: contentBounds.h,
      };
    } else if (boundsRight >= contentRight - EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: contentBounds.y,
        w: bounds.x - contentBounds.x,
        h: contentBounds.h,
      };
    } else if (bounds.y <= contentBounds.y + EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: boundsBottom,
        w: contentBounds.w,
        h: contentBottom - boundsBottom,
      };
    } else if (boundsBottom >= contentBottom - EPSILON) {
      contentBounds = {
        x: contentBounds.x,
        y: contentBounds.y,
        w: contentBounds.w,
        h: bounds.y - contentBounds.y,
      };
    } else {
      throw new Error(`Managed layout ${label} overlaps managed content region: "${identity}"`);
    }
    if (contentBounds.w <= 0 || contentBounds.h <= 0) {
      throw new Error(`Managed layout has no positive content area after ${label} "${identity}"`);
    }
  }
  return contentBounds;
}

function reserveForegroundLogoBounds(
  logos: readonly ManagedLayoutLogo[],
  assetDimensions: Readonly<Record<string, ManagedLayoutAssetDimensions>>,
  initialContentBounds: LayoutBBox,
): LayoutBBox {
  return reserveForegroundBounds(logos.map((logo) => {
    const dimensions = assetDimensions[logo.assetId];
    const ratio = dimensions && dimensions.width > 0 && dimensions.height > 0
      ? dimensions.height / dimensions.width
      : 1;
    return {
      label: "foreground logo",
      identity: logo.assetId,
      bounds: {
        x: logo.xIn,
        y: logo.yIn,
        w: logo.widthIn,
        h: logo.widthIn * ratio,
      },
    };
  }), initialContentBounds);
}

function reserveMovableTextBounds(
  theme: ManagedLayoutThemeGeometry,
  headerHeight: number,
  footerHeight: number,
  initialContentBounds: LayoutBBox,
): LayoutBBox {
  const centeredX = (SLIDE_W_INCHES - CHAPTER_TEXT_WIDTH_IN) / 2;
  const reservations: ForegroundReservation[] = [];
  if (hasText(theme.headerText)) {
    reservations.push({
      label: "movable header text",
      identity: "header",
      bounds: {
        x: theme.headerTextXIn ?? centeredX,
        y: theme.headerTextYIn ?? 0,
        w: CHAPTER_TEXT_WIDTH_IN,
        h: headerHeight,
      },
    });
  }
  if (hasText(theme.footerText)) {
    reservations.push({
      label: "movable footer text",
      identity: "footer",
      bounds: {
        x: theme.footerTextXIn ?? centeredX,
        y: theme.footerTextYIn ?? SLIDE_H_INCHES - footerHeight,
        w: CHAPTER_TEXT_WIDTH_IN,
        h: footerHeight,
      },
    });
  }
  return reserveForegroundBounds(reservations, initialContentBounds);
}

export function managedLayoutHasTimerBinding(document: MasterLayoutDocument): boolean {
  return document.slots.some((slot) => slot.name === "timer") ||
    document.elements.some((element) =>
      (element.type as string) === "timer" || element.id.includes("timer"),
    );
}

function reserveChapterTimerBounds(
  document: MasterLayoutDocument,
  theme: ManagedLayoutThemeGeometry,
  initialContentBounds: LayoutBBox,
): LayoutBBox {
  if (theme.timerEnabled !== true || managedLayoutHasTimerBinding(document)) return initialContentBounds;
  const size = theme.timerSizeIn ?? DEFAULT_TIMER_SIZE_IN;
  return reserveForegroundBounds([{
    label: "chapter timer",
    identity: "timer",
    bounds: {
      x: theme.timerXIn ?? DEFAULT_TIMER_X_IN,
      y: theme.timerYIn ?? DEFAULT_TIMER_Y_IN,
      w: size,
      h: size,
    },
  }], initialContentBounds);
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

function intersectBounds(a: LayoutBBox, b: LayoutBBox): LayoutBBox | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  if (right - x <= EPSILON || bottom - y <= EPSILON) return null;
  const roundInches = (value: number) => Number(value.toFixed(6));
  return {
    x: roundInches(x),
    y: roundInches(y),
    w: roundInches(right - x),
    h: roundInches(bottom - y),
  };
}

function memberCardGridSlot(document: MasterLayoutDocument): MemberCardGridSlot | undefined {
  return document.slots.find((slot): slot is MemberCardGridSlot => slot.kind === "member_card_grid");
}

function assertMemberCardGridFits(slot: MemberCardGridSlot, bounds: LayoutBBox): void {
  const gap = slot.gap ?? 0.18;
  if (!Number.isFinite(gap) || gap < 0) {
    throw new Error("Managed layout member-card grid has an invalid gap");
  }
  const columns = slot.framePolicy.referenceLayout
    ? Math.min(slot.capacity, 4)
    : slot.detailMode === "assignment" ? 2 : slot.detailMode === "name_only" ? 4 : 3;
  const minimumWidth = 0.75 * columns + gap * (columns - 1);
  const minimumHeight = 1.05 * 2 + gap;
  if (bounds.w < minimumWidth || bounds.h < minimumHeight) {
    throw new Error("Managed layout member-card grid does not fit available content area");
  }
}

function resolveManagedContentBounds(
  document: MasterLayoutDocument,
  sourceBounds: LayoutBBox,
  chromeReservedBounds: LayoutBBox,
): LayoutBBox {
  const cardGrid = memberCardGridSlot(document);
  if (!cardGrid) return chromeReservedBounds;

  const cardContentBounds = intersectBounds(sourceBounds, chromeReservedBounds);
  if (!cardContentBounds) {
    throw new Error("Managed layout member-card grid has no positive content area after chapter reservations");
  }
  const resolvedCardBounds = isSameBounds(sourceBounds, cardContentBounds)
    ? cardGrid.bbox
    : fitBounds(cardGrid.bbox, sourceBounds, cardContentBounds);
  assertMemberCardGridFits(cardGrid, resolvedCardBounds);
  return cardContentBounds;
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
    theme.headerAssetId,
  );
  const footerHeight = reserveBand(
    theme.footerEnabled,
    theme.footerText,
    theme.footerHeightIn,
    DEFAULT_FOOTER_HEIGHT_IN,
    "footer",
    theme.footerAssetId,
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

  const textReservedBounds = reserveMovableTextBounds(
    theme,
    headerHeight,
    footerHeight,
    targetBounds,
  );
  const timerReservedBounds = reserveChapterTimerBounds(
    document,
    theme,
    textReservedBounds,
  );
  const chromeReservedBounds = reserveForegroundLogoBounds(
    theme.logos ?? [],
    theme.assetDimensions ?? {},
    timerReservedBounds,
  );
  assertContentFitsBaseBounds(document, sourceBounds);
  const contentBounds = resolveManagedContentBounds(document, sourceBounds, chromeReservedBounds);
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
