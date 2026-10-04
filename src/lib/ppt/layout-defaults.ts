import type { LayoutSlot, MasterLayoutDocument, MemberCardDetailMode } from "./master-layout";
import { SLIDE_H_INCHES, SLIDE_W_INCHES } from "./master-layout";
import { MEMBER_CARD_SAFE_CONTENT_BOUNDS, resolveMemberCardFramePolicy } from "./member-card-layouts";
import type { TemplateKey } from "./template-slots";

type SlotSpec = Readonly<{
  name: string;
  kind: LayoutSlot["kind"];
  mediaFit?: "contain" | "cover" | "stretch";
  mediaType?: "image" | "video";
  detailMode?: MemberCardDetailMode;
  capacity?: number;
}>;

const title = (name = "title"): SlotSpec => ({ name, kind: "title" });
const subtitle = (name: string): SlotSpec => ({ name, kind: "subtitle" });
const body = (name: string): SlotSpec => ({ name, kind: "body" });
const names = (name: string): SlotSpec => ({ name, kind: "names" });
const photo = (name: string, options: Omit<SlotSpec, "name" | "kind"> = {}): SlotSpec => ({
  name,
  kind: "photo_grid",
  ...options,
});
const memberCards = (
  detailMode: MemberCardDetailMode = "assignment",
  capacity = 4,
): SlotSpec => ({ name: "member_cards", kind: "member_card_grid", detailMode, capacity });

/**
 * Canonical input regions for renderer families that have a verified field
 * contract. The factory intentionally leaves unsupported legacy families
 * empty: adding plausible-looking fields would create documents a renderer
 * cannot consume.
 */
const CANONICAL_SLOTS: Readonly<Record<string, readonly SlotSpec[]>> = {
  single_person: [title(), photo("photo"), names("name"), body("category"), body("company"), body("role")],
  // Grid roles share the original rich name shape. A separate role box is an
  // explicit single-card choice rather than a default for every member count.
  // New masters bind each portrait and text stack in one safe card region.
  // Existing saved photo_grid + names masters remain readable unchanged.
  multi_person: [title(), memberCards()],
  presenter_card: [title(), photo("photo"), names("name"), body("category"), body("company")],
  sponsor_card: [title(), photo("photo"), names("name"), subtitle("subtitle")],
  champions_auto: [title(), photo("photos"), body("names"), body("subtitles")],
  visitor_welcome: [title(), body("visitors")],
  speaker_rotation: [title(), body("launchpad"), body("slots")],
  big_value: [title(), body("label"), body("value")],
  core_values: [title(), body("values")],
  member_stats: [names("name"), body("company"), body("stats")],
  renewal_columns: [
    title(), subtitle("subtitle"), body("col1_header"), body("col1_names"), body("col2_header"),
    body("col2_names"), body("col3_header"), body("col3_names"),
  ],
  investment_card: [title(), body("left_header"), body("left_items"), body("right_header"), body("right_items")],
  i_have: [],
  external_pptx: [],
  welcome: [title("chapter_name"), body("meeting_details"), subtitle("tagline")],
  stats: [title(), body("stats")],
  person_stats: [title(), photo("photo"), body("stats")],
  ethics: [title(), body("items"), body("footnote")],
  text_content: [title(), body("content")],
  quote: [title(), body("content")],
  sponsor: [title(), photo("photo"), photo("logo"), body("sponsor_name"), body("company_name")],
  champion: [title(), photo("photo"), names("name"), body("achievement")],
  weekly_presentation: [
    title(), photo("photo"), names("name"), body("company"), body("business_type"), body("next_presenter"),
    body("timer"), photo("video_path", { mediaType: "video", mediaFit: "stretch" }),
    photo("member_intro_media", { mediaFit: "cover" }), photo("company_logo"),
  ],
  referrals_testimonials: [
    title(), photo("photo"), names("name"), body("company"), body("business_type"), body("next_presenter"),
    body("timer"), photo("video_path", { mediaType: "video", mediaFit: "stretch" }),
    photo("member_intro_media", { mediaFit: "cover" }), body("referrals"), body("one_to_ones"), body("ceus"),
  ],
  video: [title(), subtitle("subtitle"), photo("video_path", { mediaType: "video", mediaFit: "stretch" })],
  image_slide: [title(), subtitle("subtitle"), photo("image", { mediaType: "image" })],
  title_only: [title(), subtitle("subtitle")],

  // Retain the historical editor contracts for these existing layout types.
  // Their selected-renderer support is verified separately from creation.
  side_by_side: [title(), photo("photo"), names("name"), subtitle("role")],
  mentor_card: [title(), photo("photos"), names("names"), subtitle("subtitle"), body("company")],
  sponsor_video_sequence: [],
};

const textFont = {
  family: "Arial",
  size: 18,
  weight: 600 as const,
  color: "#111827",
};

function genericBBox(index: number) {
  const column = index % 2;
  const row = Math.floor(index / 2);
  return { x: 0.6 + column * 6.15, y: 1.25 + row * 0.8, w: 5.8, h: 0.55 };
}

function bboxFor(spec: SlotSpec, index: number) {
  switch (spec.name) {
    case "title":
    case "chapter_name":
      return { x: 0.6, y: 0.35, w: 12.1, h: 0.65 };
    case "photo":
      return { x: 0.6, y: 1.3, w: 3.5, h: 4.6 };
    case "photos":
      return { x: 0.6, y: 1.3, w: 6, h: 4.6 };
    case "image":
      return { x: 0.6, y: 1.2, w: 12.1, h: 5.7 };
    case "video_path":
      return { x: 9.2, y: 1.35, w: 3.5, h: 2.1 };
    case "member_intro_media":
      return { x: 4.4, y: 2.9, w: 4.5, h: 1.6 };
    case "company_logo":
    case "logo":
      return { x: 9.2, y: 3.8, w: 2.1, h: 1.4 };
    case "company":
      return { x: 4.4, y: 2.2, w: 4.5, h: 0.5 };
    case "next_presenter":
      return { x: 0.6, y: 6.35, w: 12.1, h: 0.5 };
    default:
      return genericBBox(index);
  }
}

function createSlot(spec: SlotSpec, index: number): LayoutSlot {
  const id = `default-${spec.name}-${index + 1}`;
  const bbox = bboxFor(spec, index);

  switch (spec.kind) {
    case "photo_grid":
      return {
        id,
        name: spec.name,
        kind: "photo_grid",
        bbox,
        photoShape: "rect",
        ...(spec.mediaFit ? { mediaFit: spec.mediaFit } : {}),
        ...(spec.mediaType ? { mediaType: spec.mediaType } : {}),
        ...(spec.mediaType === "video" ? { emptyState: { type: "solid", color: "#000000" } } : {}),
      };
    case "member_card_grid":
    {
      const detailMode = spec.detailMode ?? "assignment";
      const capacity = spec.capacity ?? 4;
      const geometryPolicy = resolveMemberCardFramePolicy(detailMode);
      return {
        id,
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { ...MEMBER_CARD_SAFE_CONTENT_BOUNDS },
        photoShape: "rounded_rect",
        detailMode,
        capacity,
        framePolicy: {
          ...geometryPolicy,
          capacity,
          name: { ...geometryPolicy.name, field: "name" },
        },
        gap: 0.2,
      };
    }
    case "names":
      return {
        id,
        name: spec.name,
        kind: "names",
        bbox,
        defaultFont: textFont,
        align: "left",
        verticalAlign: "middle",
      };
    case "title":
      return {
        id,
        name: spec.name,
        kind: "title",
        bbox,
        defaultFont: { ...textFont, size: 28, weight: 700 },
        align: "left",
        verticalAlign: "middle",
      };
    case "subtitle":
      return {
        id,
        name: spec.name,
        kind: "subtitle",
        bbox,
        defaultFont: textFont,
        align: "left",
        verticalAlign: "middle",
      };
    case "body":
      return { id, name: spec.name, kind: "body", bbox };
    case "logo":
      return { id, name: spec.name, kind: "logo", bbox };
  }
}

/**
 * Returns a neutral editable document with only the dynamic fields verified
 * for that renderer family. No static media is seeded into a new layout.
 */
export function defaultLayoutDocument(templateKey?: TemplateKey): MasterLayoutDocument {
  const slots = templateKey
    ? (CANONICAL_SLOTS[templateKey] ?? []).map(createSlot)
    : [];

  return {
    version: 1,
    ...(templateKey ? { templateKey } : {}),
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "theme" },
    elements: [],
    slots,
  };
}

/** Default human-friendly name for a per-template default layout. */
const STARTER_LAYOUT_NAMES = {
  multi_person: "Sponsors & teams grid",
  single_person: "Single person",
  side_by_side: "Side-by-side people",
  presenter_card: "Presenter card",
  champion: "Chapter champion",
  sponsor: "Title sponsor",
  sponsor_card: "Sponsor card",
  champions_auto: "Champions grid",
  visitor_welcome: "Welcome visitors",
  mentor_card: "Mentor card",
  stats: "Chapter statistics",
  member_stats: "Member statistics",
  person_stats: "Person statistics",
  big_value: "Key metric",
  welcome: "Welcome",
  text_content: "Text content",
  quote: "Quote",
  title_only: "Title slide",
  i_have: "I Have",
  ethics: "Code of ethics",
  core_values: "Core values",
  speaker_rotation: "Speaker rotation",
  image_slide: "Image slide",
  renewal_columns: "Renewal columns",
  investment_card: "Annual investment",
  weekly_presentation: "Weekly presentation",
  referrals_testimonials: "Referrals & testimonials",
  external_pptx: "Imported PowerPoint",
  video: "Video",
  sponsor_video_sequence: "Sponsor video sequence",
} as const satisfies Record<TemplateKey, string>;

export function starterLayoutDisplayName(templateKey: TemplateKey): string {
  return STARTER_LAYOUT_NAMES[templateKey];
}

export function defaultLayoutName(templateKey: TemplateKey): string {
  return `Starter: ${starterLayoutDisplayName(templateKey)}`;
}

/**
 * Exact persisted factory names emitted before friendly starter names.
 * Keep these only for migration/idempotence checks; new rows use defaultLayoutName.
 */
export function legacyDefaultLayoutNames(templateKey: TemplateKey): readonly string[] {
  return [`Default — ${templateKey}`, `Default - ${templateKey}`];
}
