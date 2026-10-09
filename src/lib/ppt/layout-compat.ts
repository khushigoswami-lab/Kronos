import type { MasterLayoutDocument } from "./master-layout";

// Keep this in lockstep with ppt-service/linked_chrome.py. These are the
// builder fields a selected layout may bind after the direct linked renderer
// declines the document. A layout with any other named slot would fail at
// render time, so it must not be linked from Node in the first place.
const BOUND_TEMPLATE_CAPABILITIES: Readonly<Record<string, ReadonlySet<string>>> = {
  single_person: new Set(["title", "photo", "name", "role", "category", "company"]),
  side_by_side: new Set(["title", "photo", "name", "role"]),
  multi_person: new Set(["title", "photos", "names", "member_cards"]),
  presenter_card: new Set(["title", "photo", "name", "company", "category"]),
  sponsor_card: new Set(["title", "photo", "subtitle", "name"]),
  champions_auto: new Set(["title", "photos", "names", "subtitles"]),
  visitor_welcome: new Set(["title", "visitors"]),
  speaker_rotation: new Set(["title", "slots", "launchpad"]),
  big_value: new Set(["title", "value", "label"]),
  core_values: new Set(["title", "values"]),
  member_stats: new Set(["name", "company", "stats"]),
  renewal_columns: new Set(["title", "subtitle", "col1_header", "col1_names", "col2_header", "col2_names", "col3_header", "col3_names"]),
  investment_card: new Set(["title", "left_header", "right_header", "left_items", "right_items"]),
  i_have: new Set(),
  external_pptx: new Set(),
  welcome: new Set(["chapter_name", "meeting_details", "tagline"]),
  stats: new Set(["title", "stats"]),
  person_stats: new Set(["title", "photo", "stats"]),
  ethics: new Set(["title", "items", "footnote"]),
  text_content: new Set(["title", "content"]),
  quote: new Set(["title", "content"]),
  sponsor: new Set(["title", "logo", "photo", "sponsor_name", "company_name"]),
  champion: new Set(["title", "achievement", "photo", "name"]),
  weekly_presentation: new Set(["title", "photo", "name", "company_logo", "company", "business_type", "member_intro_media", "video_path", "timer", "next_presenter"]),
  referrals_testimonials: new Set(["title", "photo", "name", "company", "business_type", "member_intro_media", "video_path", "timer", "next_presenter", "referrals", "one_to_ones", "ceus"]),
};

const CONDITIONAL_TEMPLATE_CAPABILITIES: Readonly<Record<string, ReadonlySet<string>>> = {
  multi_person: new Set(["roles"]),
};

// A stats definition can resolve to the headline-number runtime builder. The
// live VP report uses that pair; all other selected layouts render only when
// their declared template matches the effective runtime template.
const ALLOWED_LAYOUT_TEMPLATES: Readonly<Record<string, ReadonlySet<string>>> = {
  stats: new Set(["stats", "big_value"]),
};

const DIRECT_LINKED_TEMPLATES = new Set(["video", "image_slide", "title_only"]);

/**
 * True only when ppt-service can accept this selected layout for the slide's
 * effective runtime template. This mirrors linked_chrome.validate_bound_layout
 * and the stats -> big_value runtime pair used by the live VP report.
 */
export function isLayoutCompatible(
  slideTemplateKey: string | null | undefined,
  layoutDocument: MasterLayoutDocument | null | undefined,
): boolean {
  const runtimeTemplate = slideTemplateKey?.trim();
  if (!runtimeTemplate || !layoutDocument) return false;

  const layoutTemplate = layoutDocument.templateKey?.trim() || runtimeTemplate;
  const allowedTemplates = ALLOWED_LAYOUT_TEMPLATES[runtimeTemplate] ?? new Set([runtimeTemplate]);
  if (!allowedTemplates.has(layoutTemplate)) return false;

  // linked_layout.render_linked_template renders these families directly and
  // deliberately ignores unrelated saved slots. The document schema has
  // already validated their structure; no bound-layout capability check runs.
  if (DIRECT_LINKED_TEMPLATES.has(runtimeTemplate)) return true;

  const capabilities = BOUND_TEMPLATE_CAPABILITIES[layoutTemplate];
  if (!capabilities) return false;

  const staticMode = layoutDocument.meta?.sourceStaticMode ?? "overlay";
  if (staticMode !== "overlay" && staticMode !== "replace") return false;
  if (layoutTemplate === "external_pptx" && staticMode === "replace") return false;

  const conditionalCapabilities = CONDITIONAL_TEMPLATE_CAPABILITIES[layoutTemplate] ?? new Set<string>();
  const seen = new Set<string | undefined>();
  let hasMemberCards = false;
  for (const slot of layoutDocument.slots) {
    const name = slot.name;
    if (seen.has(name)) return false;
    seen.add(name);
    if (!name || (!capabilities.has(name) && !conditionalCapabilities.has(name))) return false;
    if (name === "member_cards") hasMemberCards = true;
  }

  if (hasMemberCards && layoutDocument.slots.some((slot) =>
    slot.name === "photos" || slot.name === "names" || slot.name === "roles",
  )) return false;

  return true;
}
