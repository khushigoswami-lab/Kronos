import type { SlotKind } from "./master-layout";
import type { TemplateKey } from "./template-slots";

// ============================================================================
// TEMPLATE_FIELDS - canonical field names per templateKey
//
// Each layout slot carries a `name` (lowercase, slug-cased) that Python's
// builders look up to fill in data. The user-given pretty name from the old
// `slot.label` field is replaced by these canonical names (which the editor
// shows with friendly labels).
//
// Names are case-insensitive and slugified at the boundary (POST/PATCH) so
// admins can type "Company Name" and the server stores "company_name" - they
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
  /** Starter layouts place this field; captured masters may retain native flow. */
  required: boolean;
  /** Friendly label shown in the inspector dropdown. */
  label: string;
  /** Tooltip / hint about the field's purpose. */
  hint?: string;
}>;

// Canonical field contracts for the registered editor templates. Ordering is the
// suggested display order in the inspector dropdown.

export const TEMPLATE_FIELDS: Readonly<Record<TemplateKey, ReadonlyArray<FieldSpec>>> = {
  // ?? Photo + name templates ????????????????????????????????????????????????

  multi_person: [
    { name: "member_cards", kind: "member_card_grid", required: false, label: "Member cards", hint: "Keeps each member portrait, name, category, and company together in one responsive card; six-card masters select one detail and eight-card masters show names only." },
    { name: "names", kind: "body", required: true, label: "Names and roles", hint: "Member grids keep each name and role together with their original formatting." },
    { name: "photos", kind: "photo_grid", required: true, label: "Photos" },
    { name: "roles", kind: "body", required: false, label: "Single-card role", hint: "Available only when a single-member card has a separate role box. Member grids use Names and roles." },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  single_person: [
    { name: "category", kind: "body", required: false, label: "Category" },
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "role", kind: "body", required: false, label: "Role" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  side_by_side: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "role", kind: "subtitle", required: false, label: "Role" },
  ],
  presenter_card: [
    { name: "category", kind: "body", required: false, label: "Category" },
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  champion: [
    { name: "achievement", kind: "body", required: false, label: "Achievement" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  sponsor: [
    { name: "company_name", kind: "body", required: false, label: "Company name" },
    { name: "logo", kind: "photo_grid", required: false, label: "Logo" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "sponsor_name", kind: "body", required: false, label: "Sponsor name" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  sponsor_card: [
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  champions_auto: [
    { name: "names", kind: "body", required: true, label: "Names" },
    { name: "photos", kind: "photo_grid", required: true, label: "Photos" },
    { name: "subtitles", kind: "body", required: false, label: "Subtitles" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  quote: [
    { name: "content", kind: "body", required: true, label: "Content" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  visitor_welcome: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "visitors", kind: "body", required: true, label: "Visitors" },
  ],
  mentor_card: [
    { name: "title", kind: "title", required: false, label: "Title", hint: "e.g. Mentor Coordinator / Mentors" },
    { name: "photos", kind: "photo_grid", required: true, label: "Mentor Photos", hint: "Mentor & mentee photos" },
    { name: "names", kind: "names", required: true, label: "Mentor Names", hint: "Names and designations" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Role / Mentee details", hint: "Assigned mentee or role title" },
    { name: "company", kind: "body", required: false, label: "Company Info", hint: "Company name & category" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],

  // ?? Stats / number templates ??????????????????????????????????????????????

  stats: [
    { name: "stats", kind: "body", required: true, label: "Stats" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  member_stats: [
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "stats", kind: "body", required: true, label: "Stats" },
  ],
  person_stats: [
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "stats", kind: "body", required: true, label: "Stats" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  big_value: [
    { name: "label", kind: "body", required: false, label: "Label" },
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "value", kind: "body", required: true, label: "Value" },
  ],

  // ?? Content / text templates ??????????????????????????????????????????????

  welcome: [
    { name: "chapter_name", kind: "title", required: false, label: "Chapter name" },
    { name: "meeting_details", kind: "body", required: true, label: "Meeting details" },
    { name: "tagline", kind: "subtitle", required: false, label: "Tagline" },
  ],
  text_content: [
    { name: "content", kind: "body", required: true, label: "Content" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  title_only: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
  ],
  i_have: [

  ],
  ethics: [
    { name: "footnote", kind: "body", required: false, label: "Footnote" },
    { name: "items", kind: "body", required: true, label: "Items" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  core_values: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "values", kind: "body", required: true, label: "Values" },
  ],
  speaker_rotation: [
    { name: "launchpad", kind: "body", required: false, label: "Launchpad" },
    { name: "slots", kind: "body", required: false, label: "Slots" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  image_slide: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "image", kind: "photo_grid", required: false, label: "Image" },
  ],
  renewal_columns: [
    { name: "col1_header", kind: "body", required: false, label: "Col1 header" },
    { name: "col1_names", kind: "body", required: false, label: "Col1 names" },
    { name: "col2_header", kind: "body", required: false, label: "Col2 header" },
    { name: "col2_names", kind: "body", required: false, label: "Col2 names" },
    { name: "col3_header", kind: "body", required: false, label: "Col3 header" },
    { name: "col3_names", kind: "body", required: false, label: "Col3 names" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],
  investment_card: [
    { name: "left_header", kind: "body", required: false, label: "Left header" },
    { name: "left_items", kind: "body", required: false, label: "Left items" },
    { name: "right_header", kind: "body", required: false, label: "Right header" },
    { name: "right_items", kind: "body", required: false, label: "Right items" },
    { name: "title", kind: "title", required: false, label: "Title" },
  ],

  // ?? Bespoke (multiple body slots, indexed) ????????????????????????????????

  // Weekly presentation - one slide per presenter at the meeting. Photo
  // left, member info stacked on the right (mirrors templates_weekly.py).
  weekly_presentation: [
    { name: "business_type", kind: "body", required: false, label: "Business type" },
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "company_logo", kind: "photo_grid", required: false, label: "Company logo" },
    { name: "member_intro_media", kind: "photo_grid", required: false, label: "Member intro media" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "next_presenter", kind: "body", required: false, label: "Next presenter" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "timer", kind: "body", required: false, label: "Timer" },
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "video_path", kind: "photo_grid", required: false, label: "Video path" },
  ],
  // Referrals & testimonials - photo + member info on the left, three
  // stat boxes (Referrals / 1-2-1s / CEUs) stacked on the right.
  referrals_testimonials: [
    { name: "business_type", kind: "body", required: false, label: "Business type" },
    { name: "ceus", kind: "body", required: false, label: "Ceus" },
    { name: "company", kind: "body", required: false, label: "Company" },
    { name: "member_intro_media", kind: "photo_grid", required: false, label: "Member intro media" },
    { name: "name", kind: "names", required: true, label: "Name" },
    { name: "next_presenter", kind: "body", required: false, label: "Next presenter" },
    { name: "one_to_ones", kind: "body", required: false, label: "One to ones" },
    { name: "photo", kind: "photo_grid", required: true, label: "Photo" },
    { name: "referrals", kind: "body", required: false, label: "Referrals" },
    { name: "timer", kind: "body", required: false, label: "Timer" },
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "video_path", kind: "photo_grid", required: false, label: "Video path" },
  ],

  // ?? Tier C - chrome only ??????????????????????????????????????????????????

  external_pptx: [

  ],
  video: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
    { name: "video_path", kind: "photo_grid", required: false, label: "Video path" },
  ],
  sponsor_video_sequence: [
    { name: "title", kind: "title", required: false, label: "Title" },
    { name: "logo", kind: "logo", required: false, label: "Logo" },
  ],
};

/** Text groups keep their captured run styles across editor text slot kinds. */
export function isFieldSlotKindCompatible(expected: SlotKind, actual: SlotKind): boolean {
  if (expected === "photo_grid" || expected === "member_card_grid" || expected === "logo") return actual === expected;
  return actual === "title" || actual === "subtitle" || actual === "names" || actual === "body";
}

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
