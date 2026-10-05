import { z } from "zod";
import { isFieldSlotKindCompatible, TEMPLATE_FIELDS } from "./template-fields";

// ============================================================================
// MasterLayoutDocument — JSON schema for the PPT master slide editor
//
// Each MasterLayout row stores one of these documents in its `document` JSONB
// column. Validated server-side on save (PATCH/POST /api/master-layout).
// Consumed by ppt-service/master_layout.py at PPT generation time.
//
// See docs/plans/2026-04-29-ppt-master-slide-editor.md for the architecture
// rationale (library model, slot kinds, photo-shape options, etc.).
// ============================================================================

// ── Primitives ──────────────────────────────────────────────────────────────

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Expected hex color");

const inches = z.number().finite();
const positiveInches = z.number().finite().min(0);

const bboxSchema = z.object({
  x: inches,
  y: inches,
  w: positiveInches,
  h: positiveInches,
});

const pointSchema = z.object({
  x: inches,
  y: inches,
});

const fillSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("solid"), color: hexColor }),
  z.object({
    type: z.literal("gradient"),
    from: hexColor,
    to: hexColor,
    angle: z.number().finite().min(0).max(360),
  }),
]);

const strokeSchema = z.object({
  color: hexColor,
  width: z.number().finite().min(0).max(20), // pt
});

const fontSpecSchema = z.object({
  family: z.string().min(1).max(64),
  size: z.number().finite().min(4).max(200),
  weight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700)]),
  color: hexColor,
  italic: z.boolean().optional(),
});

const hAlign = z.enum(["left", "center", "right"]);
const vAlign = z.enum(["top", "middle", "bottom"]);

export const PHOTO_SHAPES = [
  "pill",
  "circle",
  "rounded_rect",
  "rect",
  "hexagon",
  "octagon",
  "diamond",
  "arch",
  "star",
] as const;
export type PhotoShape = (typeof PHOTO_SHAPES)[number];
const photoShapeSchema = z.enum(PHOTO_SHAPES);

// ── Background ──────────────────────────────────────────────────────────────

const backgroundSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("color"), value: hexColor }),
  z.object({
    type: z.literal("image"),
    assetId: z.string().min(1).optional(),
    fit: z.enum(["fill", "cover", "contain"]),
  }),
  z.object({ type: z.literal("theme") }),
]);

// ── Static elements ─────────────────────────────────────────────────────────

const elementBase = {
  id: z.string().min(1),
};

const rectElementSchema = z.object({
  ...elementBase,
  type: z.literal("rect"),
  bbox: bboxSchema,
  fill: fillSchema,
  stroke: strokeSchema.optional(),
  cornerRadius: z.number().finite().min(0).optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
});

const textElementSchema = z.object({
  ...elementBase,
  type: z.literal("text"),
  bbox: bboxSchema,
  text: z.string(),
  font: fontSpecSchema,
  align: hAlign,
  verticalAlign: vAlign,
});

const imageElementSchema = z.object({
  ...elementBase,
  type: z.literal("image"),
  bbox: bboxSchema,
  assetId: z.string().min(1),
  opacity: z.number().finite().min(0).max(1).optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
});

const lineElementSchema = z.object({
  ...elementBase,
  type: z.literal("line"),
  from: pointSchema,
  to: pointSchema,
  stroke: strokeSchema,
});

const ellipseElementSchema = z.object({
  ...elementBase,
  type: z.literal("ellipse"),
  bbox: bboxSchema,
  fill: fillSchema,
  stroke: strokeSchema.optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
});

const arrowElementSchema = z.object({
  ...elementBase,
  type: z.literal("arrow"),
  from: pointSchema,
  to: pointSchema,
  stroke: strokeSchema,
});

const tableCellSchema = z.object({
  text: z.string(),
  font: fontSpecSchema.optional(),
  fill: fillSchema.optional(),
  align: hAlign.optional(),
  verticalAlign: vAlign.optional(),
});

const tableElementSchema = z.object({
  ...elementBase,
  type: z.literal("table"),
  bbox: bboxSchema,
  rows: z.number().int().min(1).max(50),
  cols: z.number().int().min(1).max(20),
  colWidths: z.array(z.number().finite()).optional(),
  rowHeights: z.array(z.number().finite()).optional(),
  cells: z.array(z.array(tableCellSchema)),
  borderColor: hexColor.optional(),
  borderWidth: z.number().finite().min(0).max(20).optional(),
});

const mediaElementSchema = z.object({
  ...elementBase,
  type: z.literal("media"),
  bbox: bboxSchema,
  assetId: z.string().optional(),
  url: z.string().optional(),
  mediaType: z.enum(["video", "audio"]).default("video"),
  posterAssetId: z.string().optional(),
  posterUrl: z.string().optional(),
  durationSeconds: z.number().optional(),
  autoPlay: z.boolean().optional(),
  loop: z.boolean().optional(),
});

const elementSchema = z.discriminatedUnion("type", [
  rectElementSchema,
  textElementSchema,
  imageElementSchema,
  lineElementSchema,
  ellipseElementSchema,
  arrowElementSchema,
  tableElementSchema,
  mediaElementSchema,
]);

// ── Slots (dynamic regions Python fills with meeting data) ──────────────────

export const SLOT_KINDS = ["photo_grid", "member_card_grid", "names", "title", "subtitle", "body", "logo"] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/**
 * The selected member field rendered beneath each card portrait. The member
 * card renderer owns the complete portrait/name/detail stack, so a managed
 * grid cannot separate text into a neighbouring card or chrome region.
 */
export const MEMBER_CARD_DETAIL_MODES = ["assignment", "company", "category", "name_only"] as const;
export type MemberCardDetailMode = (typeof MEMBER_CARD_DETAIL_MODES)[number];

/**
 * Design-safe cards per physical slide. The renderer uses this same contract
 * to paginate before a card can overlap its neighbours or slide chrome.
 */
export const MEMBER_CARD_CAPACITY_LIMITS = {
  assignment: 4,
  company: 6,
  category: 6,
  name_only: 8,
} as const satisfies Readonly<Record<MemberCardDetailMode, number>>;

// Canonical field name — lowercase, slug-cased, max 64 chars. Python's
// builders look up slots by this name (e.g., "title", "name", "photos",
// "company_logo"). Optional in the schema for backwards compat with
// pre-MR-2b documents; the editor falls back to slot.kind for display.
const slotName = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_]*$/, "name must be lowercase, slug-cased")
  .optional();

const slotBase = {
  id: z.string().min(1),
  /** Canonical name Python uses to find this slot's data. Optional for legacy. */
  name: slotName,
  /** @deprecated Pre-MR-2b admin-given label. Kept for backwards compat. */
  label: z.string().max(120).optional(),
  bbox: bboxSchema,
  /** Synthetic empty-field defaults keep native data flow until resized. */
  nativeGeometrySeed: bboxSchema.refine((bbox) => bbox.w > 0 && bbox.h > 0, "Native geometry must have positive dimensions").optional(),
  /** Native PowerPoint text padding, in inches, retained during reconstruction. */
  textFrame: z.object({
    marginLeft: positiveInches.max(13.333),
    marginTop: positiveInches.max(7.5),
    marginRight: positiveInches.max(13.333),
    marginBottom: positiveInches.max(7.5),
    unit: z.literal("in"),
    wordWrap: z.boolean().optional(),
  }).optional(),
};

const photoGridSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("photo_grid"),
  photoShape: photoShapeSchema,
  cornerRadius: z.number().finite().min(0).optional(),
  gap: z.number().finite().min(0).optional(),
  borderColor: hexColor.optional(),
  borderWidth: z.number().finite().min(0).max(20).optional(),
  photoSource: z.enum(["auto", "manual"]).optional(),
  overrideImages: z.array(z.string()).optional(),
  photoCount: z.number().int().min(1).max(10).optional(),
  /** Product-media slots use this to prepare video/photos for their geometry. */
  mediaFit: z.enum(["contain", "cover", "stretch"]).optional(),
  mediaType: z.enum(["image", "video"]).optional(),
  autoPlay: z.boolean().optional(),
  emptyState: z.object({ type: z.literal("solid"), color: hexColor }).optional(),
  captionConfig: z
    .object({
      enabled: z.boolean(),
      nameFont: fontSpecSchema.optional(),
      subFont: fontSpecSchema.optional(),
      height: z.number().optional(),
    })
    .optional(),
});

/**
 * Card-internal frames are stored as fractions of the computed card bounds.
 * They let every renderer use the editor/catalog geometry verbatim instead of
 * reconstructing separate formulae for portraits and member text.
 */
const memberCardRelativeFrameSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  w: z.number().finite().gt(0).max(1),
  h: z.number().finite().gt(0).max(1),
}).superRefine((frame, context) => {
  if (frame.x + frame.w > 1) {
    context.addIssue({ code: "custom", path: ["w"], message: "Card frame must stay inside the card width" });
  }
  if (frame.y + frame.h > 1) {
    context.addIssue({ code: "custom", path: ["h"], message: "Card frame must stay inside the card height" });
  }
});

const memberCardTextFitSchema = z.object({
  maxLines: z.number().int().min(1).max(20),
  preferredFontSizePt: z.number().finite().min(4).max(200),
  minFontSizePt: z.number().finite().min(4).max(200),
  overflow: z.literal("shrink_then_clamp"),
  // The renderer v1 supports only these two axes; accepting the editor's
  // generic right/bottom values would silently produce a different deck.
  horizontalAlign: z.enum(["left", "center"]),
  verticalAlign: z.enum(["top", "middle"]),
}).superRefine((fit, context) => {
  if (fit.minFontSizePt > fit.preferredFontSizePt) {
    context.addIssue({
      code: "custom",
      path: ["minFontSizePt"],
      message: "Minimum font size cannot exceed the preferred font size",
    });
  }
});

const memberCardTextFieldSchema = z.enum(["name", "assignment", "company", "category"]);
const memberCardTextFrameSchema = z.object({
  field: memberCardTextFieldSchema,
  frame: memberCardRelativeFrameSchema,
  fit: memberCardTextFitSchema,
});

const memberCardFramePolicySchema = z.object({
  version: z.literal("member_card_grid.v1"),
  coordinateSpace: z.literal("card_fraction"),
  detailMode: z.enum(MEMBER_CARD_DETAIL_MODES),
  capacity: z.number().int().min(1).max(8),
  // Unmarked v1 assignment cards retain their assignment/company captions.
  // New defaults opt into member identity content without rewriting saved
  // layouts that users already selected for a chapter.
  contentProfile: z.literal("member_identity").optional(),
  referenceLayout: z.literal(true).optional(),
  portrait: z.object({
    frame: memberCardRelativeFrameSchema,
    crop: z.literal("cover"),
  }),
  name: memberCardTextFrameSchema.extend({ field: z.literal("name") }),
  primaryDetail: memberCardTextFrameSchema.optional(),
  secondaryDetail: memberCardTextFrameSchema.optional(),
}).superRefine((policy, context) => {
  const childFrames = [
    { name: "portrait", frame: policy.portrait.frame },
    { name: "name", frame: policy.name.frame },
    ...(policy.primaryDetail ? [{ name: "primaryDetail", frame: policy.primaryDetail.frame }] : []),
    ...(policy.secondaryDetail ? [{ name: "secondaryDetail", frame: policy.secondaryDetail.frame }] : []),
  ];

  for (let left = 0; left < childFrames.length; left += 1) {
    for (let right = left + 1; right < childFrames.length; right += 1) {
      const a = childFrames[left].frame;
      const b = childFrames[right].frame;
      const overlaps = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (overlaps) {
        context.addIssue({
          code: "custom",
          path: [childFrames[right].name, "frame"],
          message: `Card frames ${childFrames[left].name} and ${childFrames[right].name} cannot overlap`,
        });
      }
    }
  }

  const primaryField = policy.primaryDetail?.field;
  const secondaryField = policy.secondaryDetail?.field;
  if (policy.detailMode === "assignment" && !policy.referenceLayout) {
    const expectedPrimaryField = policy.contentProfile === "member_identity" ? "category" : "assignment";
    if (primaryField !== expectedPrimaryField) {
      context.addIssue({
        code: "custom",
        path: ["primaryDetail"],
        message: policy.contentProfile === "member_identity"
          ? "Four-card member-identity masters require a category primary detail"
          : "Legacy four-card assignment masters require an assignment primary detail",
      });
    }
    if (secondaryField !== "company") {
      context.addIssue({
        code: "custom",
        path: ["secondaryDetail"],
        message: "Four-card assignment masters require a company secondary detail",
      });
    }
  }
  if (policy.detailMode === "company") {
    if (primaryField !== "company") {
      context.addIssue({
        code: "custom",
        path: ["primaryDetail"],
        message: "Company cards require a company primary detail",
      });
    }
    if (policy.secondaryDetail && !policy.referenceLayout) {
      context.addIssue({
        code: "custom",
        path: ["secondaryDetail"],
        message: "Company cards do not support a secondary detail",
      });
    }
  }
  if (policy.detailMode === "category") {
    if (primaryField !== "category") {
      context.addIssue({
        code: "custom",
        path: ["primaryDetail"],
        message: "Category cards require a category primary detail",
      });
    }
    if (policy.secondaryDetail && !policy.referenceLayout) {
      context.addIssue({
        code: "custom",
        path: ["secondaryDetail"],
        message: "Category cards do not support a secondary detail",
      });
    }
  }
  if (policy.detailMode === "name_only" && (policy.primaryDetail || policy.secondaryDetail)) {
    context.addIssue({
      code: "custom",
      path: ["primaryDetail"],
      message: "Name-only cards do not support detail frames",
    });
  }
});

/**
 * One atomic dynamic region for every card in a member grid. The renderer
 * computes the individual portrait/text rectangles from this region and its
 * capacity; it does not pair independent photo_grid and names slots.
 *
 * `name` deliberately is not optional: it is the one stable source binding
 * for the card renderer. Existing photo_grid + names masters remain unchanged
 * and use their legacy, optional names.
 */
const memberCardGridSlotSchema = z.object({
  ...slotBase,
  name: z.literal("member_cards"),
  kind: z.literal("member_card_grid"),
  photoShape: photoShapeSchema,
  detailMode: z.enum(MEMBER_CARD_DETAIL_MODES),
  /** Supports the catalog's 1/4/6/8 presets and reference-deck 2/3-card variants. */
  capacity: z.number().int().min(1).max(8),
  /** Exact internal portrait/name/detail geometry consumed by all renderers. */
  framePolicy: memberCardFramePolicySchema,
  cornerRadius: z.number().finite().min(0).optional(),
  gap: z.number().finite().min(0).optional(),
  borderColor: hexColor.optional(),
  borderWidth: z.number().finite().min(0).max(20).optional(),
  nameFont: fontSpecSchema.optional(),
  detailFont: fontSpecSchema.optional(),
  align: hAlign.optional(),
  verticalAlign: vAlign.optional(),
});

const namesSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("names"),
  defaultFont: fontSpecSchema,
  align: hAlign,
  verticalAlign: vAlign.optional(),
});

const titleSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("title"),
  defaultFont: fontSpecSchema,
  align: hAlign,
  verticalAlign: vAlign.optional(),
  /** Optional sample text to preview font/color/alignment choices. Not real
   * exported content — the PPT generation pipeline fills slots with actual
   * per-meeting data at generation time (once that pipeline is wired up). */
  text: z.string().max(500).optional(),
});

const subtitleSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("subtitle"),
  defaultFont: fontSpecSchema,
  align: hAlign,
  verticalAlign: vAlign.optional(),
  /** Optional sample text to preview font/color/alignment choices. Not real
   * exported content — the PPT generation pipeline fills slots with actual
   * per-meeting data at generation time (once that pipeline is wired up). */
  text: z.string().max(500).optional(),
});

const bodySlotSchema = z.object({
  ...slotBase,
  kind: z.literal("body"),
  defaultFont: fontSpecSchema.optional(),
  /** Font for the secondary line of a two-line body (a stat's label under its value). */
  labelFont: fontSpecSchema.optional(),
  align: hAlign.optional(),
  verticalAlign: vAlign.optional(),
  /** Optional sample text to preview font/color/alignment choices. Not real
   * exported content — the PPT generation pipeline fills slots with actual
   * per-meeting data at generation time (once that pipeline is wired up). */
  text: z.string().max(500).optional(),
});

const logoSlotSchema = z.object({
  ...slotBase,
  kind: z.literal("logo"),
});

const slotSchema = z.discriminatedUnion("kind", [
  photoGridSlotSchema,
  memberCardGridSlotSchema,
  namesSlotSchema,
  titleSlotSchema,
  subtitleSlotSchema,
  bodySlotSchema,
  logoSlotSchema,
]);

// ── Top-level document ──────────────────────────────────────────────────────

// Slide aspect locked to 16:9 widescreen at 13.333" × 7.5". This matches
// SLIDE_W / SLIDE_H in ppt-service/theme.py and PowerPoint's standard
// widescreen size. Future 4:3 support is out of scope (see plan).
export const SLIDE_W_INCHES = 13.333;
export const SLIDE_H_INCHES = 7.5;

const sizeSchema = z.object({
  w: z.literal(SLIDE_W_INCHES),
  h: z.literal(SLIDE_H_INCHES),
  unit: z.literal("in"),
});

// Lazy import shape — avoiding a circular dep with template-slots.ts.
// The string is validated at runtime; the constant of valid keys is
// re-exported from template-slots.ts but we don't want it pulled in here.
const templateKeyStringSchema = z.string().min(1).max(64);

const managedLayoutIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9-]*$/, "Use a lowercase catalog identifier");

const managedLayoutSchema = z.object({
  catalogId: managedLayoutIdSchema,
  category: z.enum(["titles", "images", "video", "members", "recognition", "tables"]),
  variant: managedLayoutIdSchema,
  chromeMode: z.enum(["reserved", "none"]),
  contentBounds: bboxSchema,
}).superRefine((managedLayout, context) => {
  const { contentBounds } = managedLayout;
  if (contentBounds.w <= 0 || contentBounds.h <= 0) {
    context.addIssue({
      code: "custom",
      path: ["contentBounds"],
      message: "Managed content bounds must have positive width and height",
    });
  }
  if (
    contentBounds.x < 0 ||
    contentBounds.y < 0 ||
    contentBounds.x + contentBounds.w > SLIDE_W_INCHES ||
    contentBounds.y + contentBounds.h > SLIDE_H_INCHES
  ) {
    context.addIssue({
      code: "custom",
      path: ["contentBounds"],
      message: "Managed content bounds must stay inside the 16:9 slide",
    });
  }
  if (
    managedLayout.chromeMode === "none" &&
    (contentBounds.x !== 0 ||
      contentBounds.y !== 0 ||
      contentBounds.w !== SLIDE_W_INCHES ||
      contentBounds.h !== SLIDE_H_INCHES)
  ) {
    context.addIssue({
      code: "custom",
      path: ["contentBounds"],
      message: "Chrome-free managed layouts must reserve the whole slide",
    });
  }
});

export const masterLayoutDocumentSchema = z.object({
  version: z.literal(1),
  // Optional: which templateKey this layout is designed to render for.
  // Persisted in the JSON document so the editor can categorize by purpose
  // and the slide-manager can filter compatible layouts. Older docs without
  // this field still validate; the editor falls back to parsing the layout's
  // user-facing name.
  templateKey: templateKeyStringSchema.optional(),
  size: sizeSchema,
  background: backgroundSchema,
  elements: z.array(elementSchema),
  slots: z.array(slotSchema),
  meta: z
    .object({
      notes: z.string().max(2000).optional(),
      /** Reconstructed masters replace source static shapes after exact binding. */
      sourceStaticMode: z.enum(["overlay", "replace"]).optional(),
      /** Optional catalog provenance and responsive content contract for managed layouts. */
      managedLayout: managedLayoutSchema.optional(),
    })
    .optional(),
}).superRefine((document, context) => {
  const fields = document.templateKey ? TEMPLATE_FIELDS[document.templateKey as keyof typeof TEMPLATE_FIELDS] : undefined;
  if (document.templateKey && !fields) {
    context.addIssue({ code: "custom", path: ["templateKey"], message: "Choose a supported slide type" });
  }
  if (fields) {
    const names = new Set<string>();
    const allowed = new Set(fields.map((field) => field.name));
    if (document.templateKey === "image_slide") { allowed.add("image_path"); allowed.add("photo"); }
    if ((document.templateKey === "i_have" || document.templateKey === "external_pptx") && document.slots.length) {
      context.addIssue({ code: "custom", path: ["slots"], message: "This slide type preserves its content without editable field positions" });
    }
    let imagePositions = 0;
    document.slots.forEach((slot, index) => {
      if (!slot.name || !allowed.has(slot.name)) {
        context.addIssue({ code: "custom", path: ["slots", index, "name"], message: "Choose a field supported by this slide type" });
      } else if (names.has(slot.name)) {
        context.addIssue({ code: "custom", path: ["slots", index, "name"], message: "Each field can have only one position" });
      }
      const field = fields.find((candidate) => candidate.name === slot.name);
      const expectedKind = field?.kind ?? (document.templateKey === "image_slide" ? "photo_grid" : undefined);
      if (expectedKind && !isFieldSlotKindCompatible(expectedKind, slot.kind)) {
        context.addIssue({ code: "custom", path: ["slots", index, "kind"], message: "Use a content position suitable for this field" });
      }
      if (slot.name) names.add(slot.name);
      if (document.templateKey === "image_slide" && (slot.name === "image" || slot.name === "image_path" || slot.name === "photo")) imagePositions += 1;
    });
    if (imagePositions > 1) context.addIssue({ code: "custom", path: ["slots"], message: "Use only one image field position" });
  }
  if (document.templateKey === "external_pptx" && document.meta?.sourceStaticMode === "replace") {
    context.addIssue({ code: "custom", path: ["meta", "sourceStaticMode"],
      message: "Imported presentations preserve their original content and require overlay composition" });
  }
  const memberCardSlots = document.slots.filter((slot) => slot.kind === "member_card_grid");
  if (memberCardSlots.length > 1) {
    context.addIssue({
      code: "custom",
      path: ["slots"],
      message: "Use one member-card grid region per master",
    });
  }
  if (memberCardSlots.length) {
    document.slots.forEach((slot, index) => {
      if (slot.kind === "photo_grid" || slot.kind === "names") {
        context.addIssue({
          code: "custom",
          path: ["slots", index, "kind"],
          message: "Member-card masters keep portrait and text together in member_cards",
        });
      }
    });
  }
  document.slots.forEach((slot, index) => {
    if (slot.kind !== "member_card_grid") return;
    const maxCapacity = slot.framePolicy.referenceLayout ? 8 : MEMBER_CARD_CAPACITY_LIMITS[slot.detailMode];
    if (slot.capacity > maxCapacity) {
      context.addIssue({
        code: "custom",
        path: ["slots", index, "capacity"],
        message: `${slot.detailMode} member cards support at most ${maxCapacity} per slide`,
      });
    }
    if (slot.framePolicy.detailMode !== slot.detailMode) {
      context.addIssue({
        code: "custom",
        path: ["slots", index, "framePolicy", "detailMode"],
        message: "Card frame policy detail mode must match the member-card slot",
      });
    }
    if (slot.framePolicy.capacity !== slot.capacity) {
      context.addIssue({
        code: "custom",
        path: ["slots", index, "framePolicy", "capacity"],
        message: "Card frame policy capacity must match the member-card slot",
      });
    }
  });
  document.slots.forEach((slot, index) => {
    if (slot.kind !== "photo_grid" && slot.kind !== "member_card_grid") return;
    if (slot.bbox.w <= 0) {
      context.addIssue({
        code: "custom",
        path: ["slots", index, "bbox", "w"],
        message: slot.kind === "member_card_grid" ? "Member-card width must be positive" : "Media width must be positive",
      });
    }
    if (slot.bbox.h <= 0) {
      context.addIssue({
        code: "custom",
        path: ["slots", index, "bbox", "h"],
        message: slot.kind === "member_card_grid" ? "Member-card height must be positive" : "Media height must be positive",
      });
    }
  });
});

// ── Inferred types (consumed by editor + API + Python harness fixtures) ─────

export type MasterLayoutDocument = z.infer<typeof masterLayoutDocumentSchema>;
export type LayoutBBox = z.infer<typeof bboxSchema>;
export type LayoutPoint = z.infer<typeof pointSchema>;
export type LayoutFill = z.infer<typeof fillSchema>;
export type LayoutStroke = z.infer<typeof strokeSchema>;
export type LayoutFontSpec = z.infer<typeof fontSpecSchema>;
export type LayoutBackground = z.infer<typeof backgroundSchema>;
export type LayoutElement = z.infer<typeof elementSchema>;
export type LayoutSlot = z.infer<typeof slotSchema>;
export type RectElement = z.infer<typeof rectElementSchema>;
export type TextElement = z.infer<typeof textElementSchema>;
export type ImageElement = z.infer<typeof imageElementSchema>;
export type LineElement = z.infer<typeof lineElementSchema>;
export type EllipseElement = z.infer<typeof ellipseElementSchema>;
export type ArrowElement = z.infer<typeof arrowElementSchema>;
export type TableCell = z.infer<typeof tableCellSchema>;
export type TableElement = z.infer<typeof tableElementSchema>;
export type MediaElement = z.infer<typeof mediaElementSchema>;
export type PhotoGridSlot = z.infer<typeof photoGridSlotSchema>;
export type MemberCardGridSlot = z.infer<typeof memberCardGridSlotSchema>;
export type MemberCardFramePolicy = z.infer<typeof memberCardFramePolicySchema>;
export type NamesSlot = z.infer<typeof namesSlotSchema>;
export type TitleSlot = z.infer<typeof titleSlotSchema>;
export type SubtitleSlot = z.infer<typeof subtitleSlotSchema>;
export type BodySlot = z.infer<typeof bodySlotSchema>;
export type LogoSlot = z.infer<typeof logoSlotSchema>;

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Returns a Set of the slot kinds present in the document. */
export function slotKindsIn(doc: MasterLayoutDocument): Set<SlotKind> {
  const out = new Set<SlotKind>();
  for (const s of doc.slots) out.add(s.kind);
  return out;
}

/** Returns ordered list of slots of a given kind (for multi-`body` templates). */
export function slotsOfKind<K extends SlotKind>(
  doc: MasterLayoutDocument,
  kind: K,
): Array<Extract<LayoutSlot, { kind: K }>> {
  return doc.slots.filter((s): s is Extract<LayoutSlot, { kind: K }> => s.kind === kind);
}
