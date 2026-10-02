import type { SlotKind } from "./master-layout";
import type { TemplateKey } from "./template-slots";

// ============================================================================
// TEMPLATE_FIELDS — canonical field names per templateKey
//
// Each layout slot carries a `name` (lowercase, slug-cased) that Python's
// builders look up to fill in data. The user-given pretty name from the old
// `slot.label` field is replaced by these canonical names (which the editor
// shows with friendly labels).
//
// Names are case-insensitive and slugified at the boundary (POST/PATCH) so
// admins can type "Company Name" and the server stores "company_name" — they
// never have to remember the canonical form.
//
// Per-templateKey contract published below. Phase B's Python cutover reads
// these names directly via `find_slot_by_name(layout, "<name>")`.
// ============================================================================

export type FieldSpec = Readonly<{
  /** Canonical lowercase slug Python looks up. Unique per templateKey. */
  name: string;
  /** Schema slot kind (drives kind-specific UI options like photoShape). */
  kind: SlotKind;
  /** Required = layout invalid without it (placed). */
  required: boolean;
  /** Friendly label shown in the inspector dropdown. */
  label: string;
  /** Tooltip / hint about the field's purpose. */
  hint?: string;
}>;

// All 26 templateKeys' canonical field contracts. The list ordering is the
// suggested display order in the inspector dropdown.

export const TEMPLATE_FIELDS: Readonly<Record<TemplateKey, ReadonlyArray<FieldSpec>>> = {
  // ── Photo + name templates ────────────────────────────────────────────────

  multi_person: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photos", kind: "photo_grid", required: true, label: "Photos", hint: "Grid auto-tiles N photos." },
    { name: "names", kind: "names", required: true, label: "Names", hint: "Sets typography for per-photo names." },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  single_person: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "role", kind: "subtitle", required: false, label: "Role" },
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "logo", kind: "logo", required: false, label: "Company logo" },
  ],
  side_by_side: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "role", kind: "subtitle", required: false, label: "Role" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  presenter_card: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "subtitle", kind: "subtitle", required: true, label: "Role / subtitle" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  champion: [
    { name: "title", kind: "title", required: true, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "body", kind: "body", required: false, label: "Achievement banner" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  sponsor: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo / logo art" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "company", kind: "body", required: false, label: "Company name" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  visitor_welcome: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Visitor photo" },
    { name: "names", kind: "names", required: true, label: "Visitor list" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  mentor_card: [
    { name: "title", kind: "title", required: false, label: "Title", hint: "e.g. Mentor Coordinator / Mentors" },
    { name: "photos", kind: "photo_grid", required: true, label: "Mentor Photos", hint: "Mentor & mentee photos" },
    { name: "names", kind: "names", required: true, label: "Mentor Names", hint: "Names and designations" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Role / Mentee details", hint: "Assigned mentee or role title" },
    { name: "company", kind: "body", required: false, label: "Company Info", hint: "Company name & category" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],

  // ── Stats / number templates ──────────────────────────────────────────────

  stats: [
    { name: "title", kind: "title", required: true, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Stats" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  member_stats: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Member name" },
    { name: "company", kind: "body", required: false, label: "Company name" },
    { name: "body", kind: "body", required: true, label: "Stats region" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  person_stats: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Member name" },
    { name: "body", kind: "body", required: true, label: "Stats region" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  big_value: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Value" },
    { name: "label", kind: "body", required: false, label: "Caption" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],

  // ── Content / text templates ──────────────────────────────────────────────

  welcome: [
    { name: "title", kind: "title", required: false, label: "Welcome title" },
    { name: "body", kind: "body", required: true, label: "Date / details" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  text_content: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Text" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  title_only: [
    { name: "title", kind: "title", required: true, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  i_have: [
    { name: "title", kind: "title", required: true, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Prompt (e.g. 'I have:')" },
    { name: "body", kind: "body", required: true, label: "Fill-in lines" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  ethics: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Ethics" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  core_values: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Values" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  speaker_rotation: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Schedule" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  image_slide: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Image" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  renewal_columns: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "body", kind: "body", required: true, label: "Columns" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  investment_card: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "body", kind: "body", required: true, label: "Cards" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],

  // ── Bespoke (multiple body slots, indexed) ────────────────────────────────

  // Weekly presentation — one slide per presenter at the meeting. Photo
  // left, member info stacked on the right (mirrors templates_weekly.py).
  weekly_presentation: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Member photo" },
    { name: "product_media", kind: "photo_grid", required: false, label: "Product photos / video" },
    { name: "name", kind: "names", required: true, label: "Member name" },
    { name: "category", kind: "body", required: false, label: "BNI category" },
    { name: "company", kind: "body", required: false, label: "Company name" },
    { name: "next_presenter", kind: "body", required: false, label: "Next presenter" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  // Referrals & testimonials — photo + member info on the left, three
  // stat boxes (Referrals / 1-2-1s / CEUs) stacked on the right.
  referrals_testimonials: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: false, label: "Member photo" },
    { name: "name", kind: "names", required: false, label: "Member name" },
    { name: "category", kind: "body", required: false, label: "BNI category" },
    { name: "company", kind: "body", required: false, label: "Company name" },
    { name: "next_presenter", kind: "body", required: false, label: "Next presenter" },
    { name: "stat_1", kind: "body", required: false, label: "Stat 1 — Referrals" },
    { name: "stat_2", kind: "body", required: false, label: "Stat 2 — 1-2-1s" },
    { name: "stat_3", kind: "body", required: false, label: "Stat 3 — CEUs" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],

  // ── Tier C — chrome only ──────────────────────────────────────────────────

  external_pptx: [
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  video: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
  sponsor_video_sequence: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
};

/**
 * Slugify an admin-typed field name into the canonical lowercase form Python
 * looks up. Idempotent. Truncates to 64 characters. Returns the empty string
 * for input that produces only separators.
 */
export function slugifyFieldName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

/** Look up a field spec for a templateKey + canonical name (slugifies first). */
export function findFieldSpec(
  templateKey: TemplateKey,
  rawName: string,
): FieldSpec | undefined {
  const slug = slugifyFieldName(rawName);
  return TEMPLATE_FIELDS[templateKey].find((f) => f.name === slug);
}

/**
 * Return the canonical field names that are required by the templateKey
 * but not yet placed in the layout (by `slot.name`). Editor shows a banner
 * listing these so admins know what to add.
 */
export function missingRequiredFieldNames(
  templateKey: TemplateKey,
  placedNames: ReadonlyArray<string>,
): string[] {
  const placed = new Set(placedNames.map(slugifyFieldName));
  return TEMPLATE_FIELDS[templateKey]
    .filter((f) => f.required && !placed.has(f.name))
    .map((f) => f.name);
}
