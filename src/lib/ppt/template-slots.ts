import type { MasterLayoutDocument, SlotKind } from "./master-layout";
import { masterLayoutDocumentSchema, slotKindsIn } from "./master-layout";

// ============================================================================
// TEMPLATE_SLOT_SCHEMA — required + optional slot kinds per Python templateKey
//
// Each entry maps to a key in ppt-service/slide_templates.py:TEMPLATE_MAP.
// `required` slots MUST be present in a MasterLayoutDocument for it to be
// usable by that templateKey. `optional` slots may appear; Python ignores
// unsupported kinds.
//
// `multi`/`bespoke` templates (e.g. weekly_presentation) need multiple body
// slots — admin places them on canvas and adds a friendly label. Python reads
// them by index order. The schema below uses an array of slot kinds for
// `required` (order-significant for bespoke layouts; not for simple ones).
//
// Tier C (`external_pptx`, `video`, `sponsor_video_sequence`) gets chrome-only
// MasterLayouts — no required content slots; Python passes through external
// content (an imported pptx, a video file, or a series of videos).
// ============================================================================

export type TemplateSlotSchema = Readonly<{
  required: ReadonlyArray<SlotKind>;
  optional: ReadonlyArray<SlotKind>;
}>;

export const TEMPLATE_SLOT_SCHEMA = {
  // Photo + name templates
  // `member_card_grid` is an atomic alternative to the legacy photo_grid +
  // names pair. isLayoutCompatible recognises that alternative explicitly so
  // existing masters continue to use the legacy requirements unchanged.
  multi_person: { required: ["photo_grid", "names"], optional: ["title", "logo", "member_card_grid"] },
  single_person: { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  side_by_side: { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  presenter_card: { required: ["photo_grid", "names"], optional: ["title", "body", "logo"] },
  champion: { required: ["photo_grid", "names", "title"], optional: ["body", "logo"] },
  sponsor: { required: ["photo_grid", "names"], optional: ["title", "logo"] },
  sponsor_card: { required: ["photo_grid", "names"], optional: ["title", "subtitle", "body", "logo"] },
  champions_auto: { required: ["photo_grid", "names"], optional: ["title", "subtitle", "body", "logo"] },
  visitor_welcome: { required: ["body"], optional: ["title", "names", "photo_grid", "logo"] },
  mentor_card: { required: ["photo_grid", "names"], optional: ["title", "subtitle", "body", "logo"] },

  // Stats / number templates
  stats: { required: ["title", "body"], optional: ["logo"] },
  member_stats: { required: ["names", "body"], optional: ["title", "logo"] },
  person_stats: { required: ["photo_grid", "body"], optional: ["title", "names", "logo"] },
  big_value: { required: ["body"], optional: ["title", "logo"] },

  // Content / text templates
  welcome: { required: ["body"], optional: ["title", "logo"] },
  text_content: { required: ["body"], optional: ["title", "logo"] },
  quote: { required: ["body"], optional: ["title", "subtitle", "logo"] },
  title_only: { required: ["title"], optional: ["logo"] },
  i_have: { required: [], optional: [] },
  ethics: { required: ["body"], optional: ["title", "logo"] },
  core_values: { required: ["body"], optional: ["title", "logo"] },
  speaker_rotation: { required: ["body"], optional: ["title", "logo"] },
  image_slide: { required: ["photo_grid"], optional: ["title", "subtitle", "logo"] },
  renewal_columns: { required: ["body"], optional: ["title", "logo"] },
  investment_card: { required: ["body"], optional: ["title", "logo"] },

  // Per-member templates (one slide per presenter at the meeting).
  // MR-2b moved away from index-order body slots toward named fields
  // (photo / name / company / category / next_presenter / stat_*).
  weekly_presentation: {
    required: ["photo_grid", "names"],
    optional: ["title", "body", "logo"],
  },
  referrals_testimonials: {
    required: [],
    optional: ["photo_grid", "names", "title", "body", "logo"],
  },

  // Tier C — chrome-only (no required content slots)
  external_pptx: { required: [], optional: ["logo"] },
  video: { required: [], optional: ["title", "logo"] },
  sponsor_video_sequence: { required: [], optional: ["title", "logo"] },
} as const satisfies Record<string, TemplateSlotSchema>;

export type TemplateKey = keyof typeof TEMPLATE_SLOT_SCHEMA;

export const TEMPLATE_KEYS = Object.keys(TEMPLATE_SLOT_SCHEMA) as TemplateKey[];

/** Tier C templates render external content; their layouts have no slots. */
export const TIER_C_TEMPLATES: ReadonlyArray<TemplateKey> = [
  "external_pptx",
  "video",
  "sponsor_video_sequence",
];

/** Renderer families that can resolve an atomic member-card region. */
export const MEMBER_CARD_GRID_TEMPLATE_KEYS = ["multi_person"] as const satisfies ReadonlyArray<TemplateKey>;

/** Counts a slot kind's occurrences in a required-slot list. */
function countKind(arr: ReadonlyArray<SlotKind>, kind: SlotKind): number {
  let n = 0;
  for (const k of arr) if (k === kind) n += 1;
  return n;
}

/**
 * Returns true when `doc` provides at least the multiplicity of each slot kind
 * required by `templateKey`. Used to:
 *   - filter the slide-manager "Master Layout" dropdown to compatible options
 *   - validate on save in the editor
 *
 * Notes:
 *   - For multi-`body` templates (weekly_presentation, referrals_testimonials),
 *     the doc must contain at least N body slots.
 *   - Optional slots are not enforced.
 */
export function isLayoutCompatible(
  doc: MasterLayoutDocument,
  templateKey: TemplateKey,
): boolean {
  // A declared renderer family is authoritative; similar slot kinds do not
  // make a different family safe for the selected renderer.
  if (doc.templateKey && doc.templateKey !== templateKey) return false;
  if ((templateKey === "external_pptx" || templateKey === "i_have") && doc.slots.length > 0) return false;
  if (templateKey === "external_pptx" && doc.meta?.sourceStaticMode === "replace") return false;
  if (doc.templateKey) {
    // Every positioned field must match this renderer. Fields without a
    // position keep the source builder's native geometry and rich formatting.
    // This also supports captured photo-only cards and native text groups.
    return masterLayoutDocumentSchema.safeParse(doc).success;
  }
  // New atomic card masters are a deliberate alternative to the legacy
  // photo_grid + names pair. The schema checks that they are not mixed, so
  // compatibility cannot select a renderer that would split a card's text
  // from its portrait. Existing no-template documents take the legacy path.
  if (doc.slots.some((slot) => slot.kind === "member_card_grid")) {
    return (
      (MEMBER_CARD_GRID_TEMPLATE_KEYS as ReadonlyArray<TemplateKey>).includes(templateKey) &&
      masterLayoutDocumentSchema.safeParse(doc).success
    );
  }
  const schema = TEMPLATE_SLOT_SCHEMA[templateKey];
  const docKindCounts: Record<string, number> = {};
  for (const slot of doc.slots) {
    docKindCounts[slot.kind] = (docKindCounts[slot.kind] ?? 0) + 1;
    // Mixed name/role paragraphs retain native run formatting in a body slot.
    if (slot.kind === "body" && (slot.name === "names" || slot.name === "name" || slot.name === "sponsor_name")) {
      docKindCounts.names = (docKindCounts.names ?? 0) + 1;
    }
  }
  for (const kind of new Set<SlotKind>(schema.required)) {
    const need = countKind(schema.required, kind);
    const have = docKindCounts[kind] ?? 0;
    if (have < need) return false;
  }
  return true;
}

/**
 * Returns the list of templateKeys a given layout document is compatible with.
 * Used in the editor top-bar hint ("Compatible with: multi_person, ...").
 */
export function compatibleTemplatesFor(doc: MasterLayoutDocument): TemplateKey[] {
  const out: TemplateKey[] = [];
  for (const key of TEMPLATE_KEYS) {
    if (isLayoutCompatible(doc, key)) out.push(key);
  }
  return out;
}

/**
 * Returns the missing required slot kinds for a given templateKey, accounting
 * for multiplicity. Empty array means the doc satisfies the schema.
 */
export function missingRequiredSlots(
  doc: MasterLayoutDocument,
  templateKey: TemplateKey,
): SlotKind[] {
  if (isLayoutCompatible(doc, templateKey)) return [];
  const schema = TEMPLATE_SLOT_SCHEMA[templateKey];
  const docKindCounts: Record<string, number> = {};
  for (const slot of doc.slots) {
    docKindCounts[slot.kind] = (docKindCounts[slot.kind] ?? 0) + 1;
    if (slot.kind === "body" && (slot.name === "names" || slot.name === "name" || slot.name === "sponsor_name")) {
      docKindCounts.names = (docKindCounts.names ?? 0) + 1;
    }
  }
  const missing: SlotKind[] = [];
  const seen = new Set<SlotKind>();
  for (const kind of schema.required) {
    if (seen.has(kind)) continue;
    seen.add(kind);
    const need = countKind(schema.required, kind);
    const have = docKindCounts[kind] ?? 0;
    for (let i = 0; i < need - have; i += 1) missing.push(kind);
  }
  return missing;
}

// Re-export for convenience.
export { slotKindsIn };
