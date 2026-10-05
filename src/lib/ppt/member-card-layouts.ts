/**
 * Pure reference geometry for the BNI member-card families.
 *
 * These coordinates are inches on the 13.333 × 7.5 reference deck. The
 * module owns no schema, renderer, catalog, or persisted document behaviour:
 * consumers can serialize the exported card-frame policy and use the resolved
 * output to build those layers without recreating geometry rules.
 */

export type MemberCardBounds = Readonly<{
  x: number;
  y: number;
  w: number;
  h: number;
}>;

export const REFERENCE_DECK_SIZE = { w: 13.333, h: 7.5 } as const;
export const NORMAL_CHROME_CONTENT_AREA_NORMALIZED = { x: 0.05, y: 0.18, w: 0.9, h: 0.66 } as const;
const auditedCoordinate = (value: number): number => Number(value.toFixed(5));

/**
 * Audited content area after the reference deck's header and footer chrome.
 * It deliberately retains the source multiplication rather than substituting
 * rounded coordinates, so all consumers share the same 16:9 derivation.
 */
export const MEMBER_CARD_SAFE_CONTENT_BOUNDS: MemberCardBounds = {
  x: auditedCoordinate(REFERENCE_DECK_SIZE.w * NORMAL_CHROME_CONTENT_AREA_NORMALIZED.x),
  y: auditedCoordinate(REFERENCE_DECK_SIZE.h * NORMAL_CHROME_CONTENT_AREA_NORMALIZED.y),
  w: auditedCoordinate(REFERENCE_DECK_SIZE.w * NORMAL_CHROME_CONTENT_AREA_NORMALIZED.w),
  h: auditedCoordinate(REFERENCE_DECK_SIZE.h * NORMAL_CHROME_CONTENT_AREA_NORMALIZED.h),
};

export type MemberCardDetailMode = "assignment" | "company" | "category" | "name_only";
export type MemberCardTextField = "name" | "assignment" | "company" | "category";
export type MemberCardRelativeBounds = Readonly<{ x: number; y: number; w: number; h: number }>;

/** A serializable text constraint which a renderer must apply within its frame. */
export type MemberCardTextFitPolicy = Readonly<{
  maxLines: number;
  preferredFontSizePt: number;
  minFontSizePt: number;
  overflow: "shrink_then_clamp";
  horizontalAlign: "left" | "center";
  verticalAlign: "top" | "middle";
}>;

export type MemberCardPortraitFramePolicy = Readonly<{
  frame: MemberCardRelativeBounds;
  crop: "cover";
}>;

export type MemberCardTextFramePolicy = Readonly<{
  field: MemberCardTextField;
  frame: MemberCardRelativeBounds;
  fit: MemberCardTextFitPolicy;
}>;

/**
 * Persist this exact object on a member_card_grid master. `card_fraction`
 * frames are fractions of the resolved card rectangle; no renderer-side mode
 * specific layout formula is needed or permitted.
 */
export type MemberCardFramePolicy = Readonly<{
  version: "member_card_grid.v1";
  coordinateSpace: "card_fraction";
  detailMode: MemberCardDetailMode;
  capacity: number;
  /** New all-chapter four-card masters expose category and company together. */
  contentProfile?: "member_identity";
  /** Opt-in reference arrangement; legacy saved card documents retain their geometry. */
  referenceLayout?: true;
  portrait: MemberCardPortraitFramePolicy;
  name: MemberCardTextFramePolicy;
  primaryDetail?: MemberCardTextFramePolicy;
  secondaryDetail?: MemberCardTextFramePolicy;
}>;

export type ResolvedMemberCardTextFrame = Readonly<{
  field: MemberCardTextField;
  bbox: MemberCardBounds;
  fit: MemberCardTextFitPolicy;
  insideCard: boolean;
}>;

export type MemberCardGeometry = Readonly<{
  index: number;
  bbox: MemberCardBounds;
  portrait: Readonly<{ bbox: MemberCardBounds; insideCard: boolean }>;
  name: ResolvedMemberCardTextFrame;
  primaryDetail?: ResolvedMemberCardTextFrame;
  secondaryDetail?: ResolvedMemberCardTextFrame;
  insideSafeBounds: boolean;
}>;

export type MemberCardPageGeometry = Readonly<{
  detailMode: MemberCardDetailMode;
  capacity: number;
  safeBounds: MemberCardBounds;
  rows: readonly number[];
  cardFramePolicy: MemberCardFramePolicy;
  cards: readonly MemberCardGeometry[];
}>;

type GridSpec = Readonly<{
  capacity: number;
  columns: number;
  grid: MemberCardBounds;
  columnGap: number;
  rowGap: number;
  framePolicy: MemberCardFramePolicy;
}>;

const round = auditedCoordinate;

function bounds(x: number, y: number, w: number, h: number): MemberCardBounds {
  return { x: round(x), y: round(y), w: round(w), h: round(h) };
}

function inside(inner: MemberCardBounds, outer: MemberCardBounds): boolean {
  const epsilon = 0.000_001;
  return (
    inner.x >= outer.x - epsilon &&
    inner.y >= outer.y - epsilon &&
    inner.x + inner.w <= outer.x + outer.w + epsilon &&
    inner.y + inner.h <= outer.y + outer.h + epsilon
  );
}

function relativeFrame(
  cardWidth: number,
  cardHeight: number,
  x: number,
  y: number,
  w: number,
  h: number,
): MemberCardRelativeBounds {
  return { x: x / cardWidth, y: y / cardHeight, w: w / cardWidth, h: h / cardHeight };
}

function resolveRelativeFrame(card: MemberCardBounds, frame: MemberCardRelativeBounds): MemberCardBounds {
  return bounds(
    card.x + card.w * frame.x,
    card.y + card.h * frame.y,
    card.w * frame.w,
    card.h * frame.h,
  );
}

function resolveTextFrame(card: MemberCardBounds, policy: MemberCardTextFramePolicy): ResolvedMemberCardTextFrame {
  const bbox = resolveRelativeFrame(card, policy.frame);
  return { field: policy.field, bbox, fit: policy.fit, insideCard: inside(bbox, card) };
}

const leftTitleFit: MemberCardTextFitPolicy = {
  maxLines: 2,
  preferredFontSizePt: 14,
  minFontSizePt: 10,
  overflow: "shrink_then_clamp",
  horizontalAlign: "left",
  verticalAlign: "middle",
};
const centeredTitleFit: MemberCardTextFitPolicy = {
  maxLines: 2,
  preferredFontSizePt: 13,
  minFontSizePt: 9,
  overflow: "shrink_then_clamp",
  horizontalAlign: "center",
  verticalAlign: "middle",
};
const primaryDetailFit: MemberCardTextFitPolicy = {
  maxLines: 2,
  preferredFontSizePt: 12,
  minFontSizePt: 9,
  overflow: "shrink_then_clamp",
  horizontalAlign: "left",
  verticalAlign: "top",
};
const centeredDetailFit: MemberCardTextFitPolicy = {
  maxLines: 2,
  preferredFontSizePt: 11,
  minFontSizePt: 8,
  overflow: "shrink_then_clamp",
  horizontalAlign: "center",
  verticalAlign: "middle",
};
const companyDetailFit: MemberCardTextFitPolicy = {
  maxLines: 2,
  preferredFontSizePt: 11,
  minFontSizePt: 8,
  overflow: "shrink_then_clamp",
  horizontalAlign: "left",
  verticalAlign: "top",
};

const assignmentGrid = bounds(0.75, 1.4, 11.833, 4.82);
const companyOrCategoryGrid: MemberCardBounds = {
  x: MEMBER_CARD_SAFE_CONTENT_BOUNDS.x,
  y: 1.4,
  w: MEMBER_CARD_SAFE_CONTENT_BOUNDS.w,
  h: 4.82,
};
const nameOnlyGrid: MemberCardBounds = {
  x: MEMBER_CARD_SAFE_CONTENT_BOUNDS.x,
  y: 1.4,
  w: MEMBER_CARD_SAFE_CONTENT_BOUNDS.w,
  h: 4.82,
};

const assignmentCardWidth = (assignmentGrid.w - 0.45) / 2;
const companyOrCategoryCardWidth = (companyOrCategoryGrid.w - 0.3 * 2) / 3;
const nameOnlyCardWidth = (nameOnlyGrid.w - 0.24 * 3) / 4;
const cardHeight = (4.82 - 0.3) / 2;

const assignmentFramePolicy: MemberCardFramePolicy = {
  version: "member_card_grid.v1",
  coordinateSpace: "card_fraction",
  detailMode: "assignment",
  capacity: 4,
  contentProfile: "member_identity",
  portrait: { frame: relativeFrame(assignmentCardWidth, cardHeight, 0.22, 0.18, 1.55, 1.8), crop: "cover" },
  name: { field: "name", frame: relativeFrame(assignmentCardWidth, cardHeight, 1.97, 0.18, assignmentCardWidth - 2.19, 0.42), fit: leftTitleFit },
  // Four-card team cards keep the member's public business identity in the
  // card: category and company sit beside the portrait rather than floating
  // below a separately-rendered photo grid. The slide title already names the
  // team or assignment, so repeating it in every card wastes the only safe
  // caption space and hides the category chapter admins need to present.
  primaryDetail: { field: "category", frame: relativeFrame(assignmentCardWidth, cardHeight, 1.97, 0.66, assignmentCardWidth - 2.19, 0.72), fit: primaryDetailFit },
  secondaryDetail: { field: "company", frame: relativeFrame(assignmentCardWidth, cardHeight, 1.97, 1.46, assignmentCardWidth - 2.19, 0.5), fit: companyDetailFit },
};

function companyOrCategoryFramePolicy(detailMode: "company" | "category"): MemberCardFramePolicy {
  return {
    version: "member_card_grid.v1",
    coordinateSpace: "card_fraction",
    detailMode,
    capacity: 6,
    portrait: { frame: relativeFrame(companyOrCategoryCardWidth, cardHeight, (companyOrCategoryCardWidth - 1.35) / 2, 0.14, 1.35, 1.35), crop: "cover" },
    name: { field: "name", frame: relativeFrame(companyOrCategoryCardWidth, cardHeight, 0.22, 1.55, companyOrCategoryCardWidth - 0.44, 0.28), fit: centeredTitleFit },
    primaryDetail: { field: detailMode, frame: relativeFrame(companyOrCategoryCardWidth, cardHeight, 0.22, 1.87, companyOrCategoryCardWidth - 0.44, 0.25), fit: centeredDetailFit },
  };
}

const nameOnlyFramePolicy: MemberCardFramePolicy = {
  version: "member_card_grid.v1",
  coordinateSpace: "card_fraction",
  detailMode: "name_only",
  capacity: 8,
  portrait: { frame: relativeFrame(nameOnlyCardWidth, cardHeight, (nameOnlyCardWidth - 1.18) / 2, 0.18, 1.18, 1.18), crop: "cover" },
  name: { field: "name", frame: relativeFrame(nameOnlyCardWidth, cardHeight, 0.14, 1.53, nameOnlyCardWidth - 0.28, 0.48), fit: centeredTitleFit },
};

const memberCardGridSpecs: Readonly<Record<MemberCardDetailMode, GridSpec>> = {
  assignment: {
    capacity: 4,
    columns: 2,
    grid: assignmentGrid,
    columnGap: 0.45,
    rowGap: 0.3,
    framePolicy: assignmentFramePolicy,
  },
  company: {
    capacity: 6,
    columns: 3,
    grid: companyOrCategoryGrid,
    columnGap: 0.3,
    rowGap: 0.3,
    framePolicy: companyOrCategoryFramePolicy("company"),
  },
  category: {
    capacity: 6,
    columns: 3,
    grid: companyOrCategoryGrid,
    columnGap: 0.3,
    rowGap: 0.3,
    framePolicy: companyOrCategoryFramePolicy("category"),
  },
  name_only: {
    capacity: 8,
    columns: 4,
    grid: nameOnlyGrid,
    columnGap: 0.24,
    rowGap: 0.3,
    framePolicy: nameOnlyFramePolicy,
  },
};

function assertWholeCount(count: number, label: string): void {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`${label} must be a non-negative whole number`);
  }
}

function rowsForCount(count: number, columns: number): readonly number[] {
  if (count === 0) return [];
  if (count <= columns) return [count];
  return [Math.ceil(count / 2), Math.floor(count / 2)];
}

/** Returns the maximum number of atomic cards allowed on one physical page. */
export function memberCardCapacity(detailMode: MemberCardDetailMode): number {
  return memberCardGridSpecs[detailMode].capacity;
}

/** Returns the exact serializable internal-card policy for the selected master mode. */
export function resolveMemberCardFramePolicy(detailMode: MemberCardDetailMode): MemberCardFramePolicy {
  return memberCardGridSpecs[detailMode].framePolicy;
}

/** Splits a resolved roster into physical page sizes without inspecting member identity or text. */
export function paginateMemberCardCount(detailMode: MemberCardDetailMode, count: number): readonly number[] {
  assertWholeCount(count, "Member-card count");
  const capacity = memberCardCapacity(detailMode);
  const pages: number[] = [];
  for (let remaining = count; remaining > 0; remaining -= capacity) {
    pages.push(Math.min(capacity, remaining));
  }
  return pages;
}

/**
 * Resolves one page of atomic member cards. A caller must first paginate counts
 * above the selected detail mode's capacity.
 */
export function resolveMemberCardPageGeometry(
  detailMode: MemberCardDetailMode,
  count: number,
): MemberCardPageGeometry {
  assertWholeCount(count, "Member-card page count");
  const spec = memberCardGridSpecs[detailMode];
  if (count === 0 || count > spec.capacity) {
    throw new Error(`Member-card page count for ${detailMode} must be between 1 and ${spec.capacity}`);
  }

  const cardWidth = (spec.grid.w - spec.columnGap * (spec.columns - 1)) / spec.columns;
  const resolvedCardHeight = (spec.grid.h - spec.rowGap) / 2;
  const rows = rowsForCount(count, spec.columns);
  const singleRowY = spec.grid.y + (spec.grid.h - resolvedCardHeight) / 2;
  const cards: MemberCardGeometry[] = [];
  let index = 0;

  rows.forEach((rowCount, rowIndex) => {
    const rowWidth = rowCount * cardWidth + (rowCount - 1) * spec.columnGap;
    const rowX = spec.grid.x + (spec.grid.w - rowWidth) / 2;
    const rowY = rows.length === 1 ? singleRowY : spec.grid.y + rowIndex * (resolvedCardHeight + spec.rowGap);

    for (let column = 0; column < rowCount; column += 1) {
      const bbox = bounds(rowX + column * (cardWidth + spec.columnGap), rowY, cardWidth, resolvedCardHeight);
      const portraitBounds = resolveRelativeFrame(bbox, spec.framePolicy.portrait.frame);
      cards.push({
        index,
        bbox,
        portrait: { bbox: portraitBounds, insideCard: inside(portraitBounds, bbox) },
        name: resolveTextFrame(bbox, spec.framePolicy.name),
        ...(spec.framePolicy.primaryDetail ? { primaryDetail: resolveTextFrame(bbox, spec.framePolicy.primaryDetail) } : {}),
        ...(spec.framePolicy.secondaryDetail ? { secondaryDetail: resolveTextFrame(bbox, spec.framePolicy.secondaryDetail) } : {}),
        insideSafeBounds: inside(bbox, MEMBER_CARD_SAFE_CONTENT_BOUNDS),
      });
      index += 1;
    }
  });

  return {
    detailMode,
    capacity: spec.capacity,
    safeBounds: MEMBER_CARD_SAFE_CONTENT_BOUNDS,
    rows,
    cardFramePolicy: spec.framePolicy,
    cards,
  };
}

export type ReferenceMemberCard = Readonly<{
  index: number;
  bbox: MemberCardBounds;
  portrait: Readonly<{ bbox: MemberCardBounds }>;
  text: readonly Readonly<{ field: MemberCardTextField; bbox: MemberCardBounds }>[];
}>;

/** Reference portraits and their own captions, resolved against the actual safe body. */
export function resolveReferenceMemberCardPageGeometry(
  count: number,
  fields: readonly Exclude<MemberCardTextField, "name">[],
  contentBounds: MemberCardBounds = MEMBER_CARD_SAFE_CONTENT_BOUNDS,
): Readonly<{ rows: readonly number[]; cards: readonly ReferenceMemberCard[] }> {
  if (!Number.isInteger(count) || count < 1 || count > 8) throw new Error("Reference member count must be between 1 and 8");
  if (fields.length > 2 || new Set(fields).size !== fields.length) throw new Error("Reference captions require up to two distinct details");
  if (![contentBounds.x, contentBounds.y, contentBounds.w, contentBounds.h].every(Number.isFinite) || contentBounds.w <= 0 || contentBounds.h <= 0) throw new Error("Reference body must have positive finite bounds");
  const cards: ReferenceMemberCard[] = [];
  if (count === 1) {
    const photoHeight = Math.min(contentBounds.h, contentBounds.w * 0.33 / 0.8);
    const photoWidth = photoHeight * 0.8;
    const photo = bounds(contentBounds.x, contentBounds.y + (contentBounds.h - photoHeight) / 2, photoWidth, photoHeight);
    const textX = photo.x + photo.w + 0.45;
    const textWidth = contentBounds.x + contentBounds.w - textX;
    const textHeight = 0.82 + fields.length * 0.84;
    if (textWidth <= 0) throw new Error("Reference cards do not fit the selected body");
    const textScale = Math.min(1, contentBounds.h / textHeight);
    const textY = contentBounds.y + (contentBounds.h - textHeight * textScale) / 2;
    const text = [{ field: "name" as const, bbox: bounds(textX, textY, textWidth, 0.82 * textScale) }, ...fields.map((field, index) => ({field, bbox: bounds(textX, textY + (0.94 + index * 0.84) * textScale, textWidth, 0.72 * textScale)}))];
    return { rows: [1], cards: [{ index: 0, bbox: { ...contentBounds }, portrait: { bbox: photo }, text }] };
  }
  const columns = count <= 4 ? count : count <= 6 ? 3 : 4;
  const rowCounts = count <= 4 ? [count] : [columns, count - columns];
  const gap = 0.18;
  const cardWidth = (contentBounds.w - gap * (columns - 1)) / columns;
  const cardHeight = (contentBounds.h - gap * (rowCounts.length - 1)) / rowCounts.length;
  const captionHeight = (fields.length + 1) * 0.28 + fields.length * 0.035;
  const photoHeight = Math.min(cardHeight - captionHeight - 0.07, cardWidth * 0.88 / 0.8);
  if (photoHeight <= 0 || cardWidth <= 0) throw new Error("Reference cards do not fit the selected body");
  const photoWidth = photoHeight * 0.8;
  rowCounts.forEach((rowCount, row) => {
    const rowWidth = rowCount * cardWidth + (rowCount - 1) * gap;
    const x = contentBounds.x + (contentBounds.w - rowWidth) / 2;
    const y = contentBounds.y + row * (cardHeight + gap);
    for (let column = 0; column < rowCount; column++) {
      const card = bounds(x + column * (cardWidth + gap), y, cardWidth, cardHeight);
      const groupY = card.y + Math.max(0, (card.h - photoHeight - captionHeight - 0.07) / 2);
      const portrait = bounds(card.x + (card.w - photoWidth) / 2, groupY, photoWidth, photoHeight);
      const captionY = portrait.y + portrait.h + 0.07;
      const text = ["name" as const, ...fields].map((field, index) => ({ field, bbox: bounds(card.x, captionY + index * 0.315, card.w, 0.28) }));
      cards.push({ index: cards.length, bbox: card, portrait: { bbox: portrait }, text });
    }
  });
  return { rows: rowCounts, cards };
}

export type MemberRunFamily = "weekly" | "referral" | "fastest_finger_first";
export type MemberRunVariant = "standard" | "no_photo" | "final_member" | "final_member_no_photo";
export type PortraitFrame = Readonly<{ kind: "photo" | "fallback"; bbox: MemberCardBounds }>;
export type MetricFrame = Readonly<{ key: "referrals" | "one_to_ones" | "ceus"; bbox: MemberCardBounds }>;
export type CountdownMediaFrame = Readonly<{
  kind: "countdown";
  bbox: MemberCardBounds;
  poster: MemberCardBounds;
  seconds: 15 | 30;
}>;

export type SingleMemberPresentationGeometry = Readonly<{
  family: MemberRunFamily;
  variant: MemberRunVariant;
  safeBounds: MemberCardBounds;
  title: MemberCardBounds;
  portrait: PortraitFrame;
  name: MemberCardBounds;
  category?: MemberCardBounds;
  company?: MemberCardBounds;
  nextPresenter?: MemberCardBounds;
  metrics?: readonly MetricFrame[];
  timer?: Readonly<MemberCardBounds & { seconds: 15 | 30 }>;
  /** Countdown media and its poster occupy the timer frame; FFF has neither. */
  media?: CountdownMediaFrame;
}>;

const presenterTitle = bounds(3, 0.27, 7, 0.94);
const presenterPortrait = bounds(0.55, 1.5, 3.8, 4.5);
const weeklyFields = {
  name: bounds(4.7, 1.55, 8.3, 0.95),
  category: bounds(4.7, 2.6, 8.3, 1.1),
  company: bounds(4.7, 3.75, 8.3, 1.3),
  nextPresenter: bounds(4.7, 5.1, 8.3, 0.85),
} as const;
const { nextPresenter: weeklyNextPresenter, ...weeklyIdentityFields } = weeklyFields;
const scorecardFields = {
  name: bounds(5, 1.55, 4, 0.95),
  category: bounds(5, 2.6, 4, 0.9),
  company: bounds(5, 3.55, 4, 1.1),
  nextPresenter: bounds(5, 4.7, 4, 0.7),
} as const;
const fastestFingerFirstNextPresenter = bounds(5, 4.7, 4, 0.7);
const weeklyTimer = { ...bounds(10.2, 6.2, 1.3, 1.3), seconds: 30 } as const;
const referralTimer = { ...bounds(10.2, 6.2, 1.3, 1.3), seconds: 15 } as const;
const referralMetrics: readonly MetricFrame[] = [
  { key: "referrals", bbox: bounds(9.3, 1.5, 3, 1.15) },
  { key: "one_to_ones", bbox: bounds(9.3, 2.8, 3, 1.15) },
  { key: "ceus", bbox: bounds(9.3, 4.1, 3, 1.15) },
];

function countdownMediaFor(timer: Readonly<MemberCardBounds & { seconds: 15 | 30 }>): CountdownMediaFrame {
  const { seconds, ...frame } = timer;
  return { kind: "countdown", bbox: { ...frame }, poster: { ...frame }, seconds };
}

function hasPhoto(variant: MemberRunVariant): boolean {
  return variant === "standard" || variant === "final_member";
}

function hasNextPresenter(variant: MemberRunVariant): boolean {
  return variant === "standard" || variant === "no_photo";
}

/**
 * Returns the exact reference-deck bounds for one member presentation family.
 * No-photo changes only the portrait frame kind; final-member removes only the
 * next-presenter field. Weekly and referral expose their countdown media/poster
 * within the timer frame; Fastest Finger First intentionally has neither.
 */
export function resolveSingleMemberPresentationGeometry(
  family: MemberRunFamily,
  variant: MemberRunVariant = "standard",
): SingleMemberPresentationGeometry {
  const portrait: PortraitFrame = { kind: hasPhoto(variant) ? "photo" : "fallback", bbox: presenterPortrait };
  const nextPresenter = hasNextPresenter(variant)
    ? (family === "weekly"
      ? weeklyNextPresenter
      : family === "fastest_finger_first"
        ? fastestFingerFirstNextPresenter
        : scorecardFields.nextPresenter)
    : undefined;

  if (family === "weekly") {
    return {
      family,
      variant,
      safeBounds: MEMBER_CARD_SAFE_CONTENT_BOUNDS,
      title: presenterTitle,
      portrait,
      ...weeklyIdentityFields,
      ...(nextPresenter ? { nextPresenter } : {}),
      timer: weeklyTimer,
      media: countdownMediaFor(weeklyTimer),
    };
  }

  if (family === "referral") {
    return {
      family,
      variant,
      safeBounds: MEMBER_CARD_SAFE_CONTENT_BOUNDS,
      title: presenterTitle,
      portrait,
      name: scorecardFields.name,
      category: scorecardFields.category,
      company: scorecardFields.company,
      ...(nextPresenter ? { nextPresenter } : {}),
      metrics: referralMetrics,
      timer: referralTimer,
      media: countdownMediaFor(referralTimer),
    };
  }

  return {
    family,
    variant,
    safeBounds: MEMBER_CARD_SAFE_CONTENT_BOUNDS,
    title: presenterTitle,
    portrait,
    name: scorecardFields.name,
    ...(nextPresenter ? { nextPresenter } : {}),
  };
}
