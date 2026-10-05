import { defaultLayoutDocument } from "./layout-defaults";
import { SLIDE_H_INCHES, SLIDE_W_INCHES, type LayoutBBox, type LayoutSlot, type MasterLayoutDocument, type MemberCardDetailMode } from "./master-layout";
import {
  MEMBER_CARD_SAFE_CONTENT_BOUNDS,
  resolveMemberCardFramePolicy,
  resolveSingleMemberPresentationGeometry,
  type MemberCardFramePolicy,
} from "./member-card-layouts";
import type { TemplateKey } from "./template-slots";

export type ManagedLayoutCategory = NonNullable<NonNullable<MasterLayoutDocument["meta"]>["managedLayout"]>["category"];
export const MANAGED_LAYOUT_CATEGORIES: readonly { id: ManagedLayoutCategory; label: string }[] = [
  { id: "titles", label: "Opening & sections" },
  { id: "images", label: "Images" },
  { id: "video", label: "Video" },
  { id: "members", label: "Members & presenters" },
  { id: "recognition", label: "Clubs & recognition" },
  { id: "tables", label: "Lists & numbers" },
];

export interface ManagedLayoutCatalogEntry {
  id: string;
  category: ManagedLayoutCategory;
  templateKey: TemplateKey;
  variant: string;
  name: string;
  description: string;
}

function entry(templateKey: TemplateKey, category: ManagedLayoutCategory, name: string, variant = "standard", description = "Ready positions for this slide's content. Chapter branding is added automatically."): ManagedLayoutCatalogEntry {
  return { id: `bni-${templateKey.replaceAll("_", "-")}-${variant}`, templateKey, category, variant, name, description };
}

/** Reusable source designs; these contain no chapter IDs, member data or owned asset references. */
export const MANAGED_LAYOUT_CATALOG: readonly ManagedLayoutCatalogEntry[] = [
  entry("welcome", "titles", "Meeting welcome"),
  entry("title_only", "titles", "Section title"),
  entry("text_content", "titles", "Title & content"),
  entry("quote", "titles", "Quote"),
  entry("ethics", "titles", "Code of ethics"),
  entry("core_values", "titles", "Core values"),
  entry("image_slide", "images", "Title & image", "centred"),
  entry("image_slide", "images", "Large branded image", "branded-large"),
  entry("image_slide", "images", "Image & caption", "split"),
  entry("video", "video", "Title & centred video", "centred"),
  entry("video", "video", "Full-slide video", "full-slide", "Video fills the slide. Chapter header, footer and logos are hidden."),
  entry("video", "video", "Large branded video", "branded-large"),
  entry("video", "video", "Video & text", "split"),
  entry("single_person", "members", "Member portrait"),
  entry("side_by_side", "members", "Photo & introduction"),
  entry("multi_person", "members", "Member identity group", "standard", "Up to eight paired portraits and names; assignment settings control the selected details."),
  entry("multi_person", "members", "Assignment hero", "assignment-hero", "One member card with portrait, name, assignment, and company."),
  entry("multi_person", "members", "Role & assignment team", "assignment-grid", "Up to eight paired portraits, names and assignment-selected subtitles."),
  entry("multi_person", "members", "Name-only roster", "name-only-roster", "Up to eight member cards with portraits and names."),
  entry("multi_person", "members", "Member profile hero", "profile-hero", "One member card with portrait, name and company."),
  entry("presenter_card", "members", "Presenter card"),
  entry("weekly_presentation", "members", "Weekly presenter"),
  entry("weekly_presentation", "members", "Weekly presenter + product media", "presenter-product-media", "Presenter identity with approved product photos or video."),
  entry("referrals_testimonials", "members", "Referral & testimonial scorecard"),
  entry("referrals_testimonials", "members", "Fastest Finger First", "fastest-finger-first", "One member and the next presenter."),
  entry("referrals_testimonials", "members", "Referral & testimonial + product media", "presenter-product-media", "Presenter identity, scorecard and approved product photos or video."),
  entry("mentor_card", "members", "Mentor card"),
  entry("visitor_welcome", "members", "Visitor welcome"),
  entry("champion", "recognition", "Champion portrait"),
  entry("champions_auto", "recognition", "Champions group"),
  entry("multi_person", "recognition", "Recognition grid — category", "recognition-grid", "Up to eight paired portraits, names and selected category details."),
  entry("multi_person", "recognition", "Recognition grid — company", "recognition-company-grid", "Up to eight paired portraits, names and selected company details."),
  entry("sponsor_card", "recognition", "Club member"),
  entry("sponsor", "recognition", "Sponsor"),
  entry("stats", "tables", "Chapter statistics"),
  entry("member_stats", "tables", "Member statistics"),
  entry("person_stats", "tables", "Portrait & statistics"),
  entry("big_value", "tables", "Headline number"),
  entry("speaker_rotation", "tables", "Speaker schedule"),
  entry("renewal_columns", "tables", "Renewal columns"),
  entry("investment_card", "tables", "Investment comparison"),
  entry("external_pptx", "titles", "Embedded presentation", "standard", "Preserves the inserted presentation while applying chapter overlay styling."),
];

export function managedLayoutsForTemplate(templateKey?: string | null): readonly ManagedLayoutCatalogEntry[] {
  return templateKey ? MANAGED_LAYOUT_CATALOG.filter(choice => choice.templateKey === templateKey) : MANAGED_LAYOUT_CATALOG;
}

const box = (x: number, y: number, w: number, h: number): LayoutBBox => ({ x, y, w, h });
const copyBox = ({ x, y, w, h }: LayoutBBox): LayoutBBox => ({ x, y, w, h });
const TITLE = box(0.55, 0.3, 12.233, 0.65);
const FULL = box(0, 0, SLIDE_W_INCHES, SLIDE_H_INCHES);
// Export palette follows the supplied BNI reference: prominent red names, dark details.
const CARD_NAME_FONT = { family: "Arial", size: 18, weight: 700 as const, color: "#C8102E" };
const CARD_DETAIL_FONT = { family: "Arial", size: 11, weight: 500 as const, color: "#334155" };

type MemberCardPreset = Readonly<{
  detailMode: MemberCardDetailMode;
  capacity: number;
}>;

function memberCardPreset(choice: ManagedLayoutCatalogEntry): MemberCardPreset | undefined {
  if (choice.templateKey === "multi_person" && choice.variant === "standard") {
    return { detailMode: "assignment", capacity: 8 };
  }
  switch (choice.variant) {
    case "assignment-hero": return { detailMode: "assignment", capacity: 1 };
    case "assignment-grid": return { detailMode: "assignment", capacity: 8 };
    case "recognition-grid": return { detailMode: "category", capacity: 8 };
    case "recognition-company-grid": return { detailMode: "company", capacity: 8 };
    case "name-only-roster": return { detailMode: "name_only", capacity: 8 };
    case "profile-hero": return { detailMode: "company", capacity: 1 };
    default: return undefined;
  }
}

function roleAssignmentTeamFramePolicy(
  framePolicy: MemberCardFramePolicy,
): MemberCardFramePolicy {
  const { contentProfile, ...assignmentPolicy } = framePolicy;
  if (contentProfile !== "member_identity") throw new Error("Role and assignment team requires a member identity source policy");
  if (!assignmentPolicy.primaryDetail) throw new Error("Role and assignment team requires a primary detail frame");
  return {
    ...assignmentPolicy,
    name: { ...assignmentPolicy.name, field: "name" },
    primaryDetail: { ...assignmentPolicy.primaryDetail, field: "assignment" },
  };
}

function cardSlot(choice: ManagedLayoutCatalogEntry, preset: MemberCardPreset): LayoutSlot {
  const geometryPolicy = resolveMemberCardFramePolicy(preset.detailMode);
  // The two purpose-named assignment masters deliberately use the original
  // assignment/company card contract. The identity group keeps category and
  // company, so the chooser no longer presents duplicate four-card choices.
  const frameBase = choice.variant === "assignment-hero" || choice.variant === "assignment-grid"
    ? roleAssignmentTeamFramePolicy(geometryPolicy)
    : geometryPolicy;
  const framePolicy: Extract<LayoutSlot, { kind: "member_card_grid" }>["framePolicy"] = {
    ...frameBase,
    referenceLayout: true,
    capacity: preset.capacity,
    name: { ...frameBase.name, field: "name" },
  };
  return {
    id: `managed-${choice.variant}-member-cards`,
    name: "member_cards",
    kind: "member_card_grid",
    bbox: { ...MEMBER_CARD_SAFE_CONTENT_BOUNDS },
    photoShape: "rounded_rect",
    detailMode: preset.detailMode,
    capacity: preset.capacity,
    framePolicy,
    nameFont: CARD_NAME_FONT,
    detailFont: CARD_DETAIL_FONT,
    align: "center",
    verticalAlign: "middle",
  };
}

function dailyMemberSlotNames(choice: ManagedLayoutCatalogEntry): readonly string[] | undefined {
  if (choice.templateKey === "weekly_presentation") {
    return ["title", "photo", "name", "business_type", "company", "next_presenter", "timer",
      ...(choice.variant === "presenter-product-media" ? ["member_intro_media"] : [])];
  }
  if (choice.templateKey === "referrals_testimonials" && ["standard", "presenter-product-media"].includes(choice.variant)) {
    return ["title", "photo", "name", "business_type", "company", "next_presenter", "timer", "referrals", "one_to_ones", "ceus",
      ...(choice.variant === "presenter-product-media" ? ["member_intro_media"] : [])];
  }
  if (choice.templateKey === "referrals_testimonials" && choice.variant === "fastest-finger-first") {
    return ["title", "photo", "name", "next_presenter"];
  }
  return undefined;
}

function mediaPositions(choice: ManagedLayoutCatalogEntry): Record<string, LayoutBBox> {
  const mediaName = choice.templateKey === "video" ? "video_path" : "image";
  if (choice.variant === "full-slide") return { [mediaName]: FULL };
  if (choice.variant === "split") return {
    title: TITLE, [mediaName]: box(0.55, 1.2, 7.5, 5.65), subtitle: box(8.4, 1.2, 4.383, 5.65),
  };
  if (choice.variant === "branded-large") return {
    title: TITLE, [mediaName]: box(0.55, 1.15, 12.233, 5.55), subtitle: box(0.55, 6.9, 12.233, 0.35),
  };
  return { title: TITLE, [mediaName]: box(1.6665, 1.15, 10, 5.625), subtitle: box(0.55, 6.95, 12.233, 0.35) };
}

function dailyMemberPositions(choice: ManagedLayoutCatalogEntry): Record<string, LayoutBBox> {
  const family = choice.templateKey === "weekly_presentation"
    ? "weekly"
    : choice.variant === "fastest-finger-first"
      ? "fastest_finger_first"
      : "referral";
  const geometry = resolveSingleMemberPresentationGeometry(family);
  if (choice.variant === "presenter-product-media") {
    const positions: Record<string, LayoutBBox> = {
      title: copyBox(geometry.title),
      photo: box(0.75, 1.65, 2.65, 3.1),
      name: box(3.65, 1.65, 2.65, 0.9),
      business_type: box(3.65, 2.78, 2.65, 0.75),
      company: box(3.65, 3.75, 2.65, 1),
      member_intro_media: box(6.75, 1.65, 5.833333333333333, 3.28125),
      timer: copyBox(geometry.timer!),
    };
    if (choice.templateKey === "weekly_presentation") {
      positions.next_presenter = box(0.75, 5, 11.833333333333334, 0.75);
      return positions;
    }
    positions.referrals = box(0.75, 5, 1.68, 1.1);
    positions.one_to_ones = box(2.62, 5, 1.68, 1.1);
    positions.ceus = box(4.49, 5, 1.68, 1.1);
    positions.next_presenter = box(6.75, 5, 5.833333333333333, 0.75);
    return positions;
  }
  const positions: Record<string, LayoutBBox> = {
    title: copyBox(geometry.title),
    photo: copyBox(geometry.portrait.bbox),
    name: copyBox(geometry.name),
  };
  if (geometry.category) positions.business_type = copyBox(geometry.category);
  if (geometry.company) positions.company = copyBox(geometry.company);
  if (geometry.nextPresenter) positions.next_presenter = copyBox(geometry.nextPresenter);
  if (geometry.timer) positions.timer = copyBox(geometry.timer);
  for (const metric of geometry.metrics ?? []) positions[metric.key] = copyBox(metric.bbox);
  return positions;
}

function contentPositions(choice: ManagedLayoutCatalogEntry, slots: LayoutSlot[]): Record<string, LayoutBBox> {
  if (choice.templateKey === "video" || choice.templateKey === "image_slide") return mediaPositions(choice);
  if (choice.templateKey === "weekly_presentation" || choice.templateKey === "referrals_testimonials") return dailyMemberPositions(choice);
  const positions: Record<string, LayoutBBox> = { title: TITLE, chapter_name: TITLE };
  if (choice.templateKey === "welcome") return { ...positions, meeting_details: box(0.9, 2, 11.533, 2.7), tagline: box(0.9, 5.2, 11.533, 0.8) };
  if (choice.templateKey === "title_only") return { title: box(0.9, 2.25, 11.533, 1.1), subtitle: box(0.9, 3.65, 11.533, 1.1) };
  if (choice.templateKey === "renewal_columns") {
    for (let col = 1; col <= 3; col++) {
      const x = 0.55 + (col - 1) * 4.13;
      positions[`col${col}_header`] = box(x, 1.5, 3.95, 0.6);
      positions[`col${col}_names`] = box(x, 2.3, 3.95, 4.6);
    }
    positions.subtitle = box(0.55, 1.05, 12.233, 0.3);
    return positions;
  }
  if (choice.templateKey === "investment_card") return { ...positions,
    left_header: box(0.55, 1.4, 5.95, 0.6), right_header: box(6.833, 1.4, 5.95, 0.6),
    left_items: box(0.55, 2.2, 5.95, 4.6), right_items: box(6.833, 2.2, 5.95, 4.6),
  };
  if (["multi_person", "champions_auto", "mentor_card"].includes(choice.templateKey)) return { ...positions,
    photos: box(0.55, 1.25, 12.233, 3.75), names: box(0.55, 5.15, 12.233, 0.8),
    subtitles: box(0.55, 6.1, 12.233, 0.8), subtitle: box(0.55, 6.1, 12.233, 0.4), company: box(0.55, 6.65, 12.233, 0.4),
  };
  const hasPhoto = slots.some(slot => slot.name === "photo");
  const richMember = ["weekly_presentation", "referrals_testimonials"].includes(choice.templateKey);
  if (hasPhoto) positions.photo = box(0.55, 1.3, 3.3, 4.7);
  const content = slots.filter(slot => !["title", "chapter_name", "photo", "video_path", "member_intro_media", "company_logo", "logo", "next_presenter", "timer"].includes(slot.name ?? ""));
  const availableH = 5.65;
  const gap = 0.18;
  const rowH = Math.min(content.length <= 2 ? 2.65 : 0.75, (availableH - gap * Math.max(0, content.length - 1)) / Math.max(1, content.length));
  content.forEach((slot, index) => {
    positions[slot.name!] = box(hasPhoto ? 4.3 : 0.55, 1.3 + index * (rowH + gap), hasPhoto ? (richMember ? 4.4 : 8.483) : 12.233, rowH);
  });
  positions.video_path = box(9.15, 1.3, 3.6, 2.025);
  positions.member_intro_media = box(9.15, 3.55, 3.6, 2.025);
  positions.company_logo = box(9.15, 5.85, 2.1, 0.85);
  positions.logo = box(9.15, 5.85, 2.1, 0.85);
  positions.next_presenter = box(0.55, 7, 10.8, 0.3);
  positions.timer = box(11.8, 7, 0.9, 0.3);
  return positions;
}

export function createManagedLayoutDocument(id: string): MasterLayoutDocument {
  const choice = MANAGED_LAYOUT_CATALOG.find(value => value.id === id);
  if (!choice) throw new Error("Unknown slide master choice");
  const base = defaultLayoutDocument(choice.templateKey);
  const preset = memberCardPreset(choice);
  const dailySlots = dailyMemberSlotNames(choice);
  const fullSlide = choice.variant === "full-slide";
  const baseSlots = preset
    ? []
    : fullSlide
      ? base.slots.filter(slot => slot.name === "video_path")
      : dailySlots
        ? base.slots.filter(slot => dailySlots.includes(slot.name ?? ""))
        : base.slots;
  const positions = contentPositions(choice, baseSlots);
  const slots = preset ? [cardSlot(choice, preset)] : baseSlots.map(slot => {
    const mediaFit = slot.name === "member_intro_media" && choice.variant === "presenter-product-media"
      ? "contain" as const
      : slot.kind === "photo_grid" && (choice.templateKey === "video" || choice.templateKey === "image_slide")
        ? fullSlide ? "cover" as const : "contain" as const
        : undefined;
    return { ...slot, bbox: { ...positions[slot.name!] }, ...(mediaFit ? { mediaFit } : {}) };
  });
  const externalPresentation = choice.templateKey === "external_pptx";
  const contentBounds = preset ? MEMBER_CARD_SAFE_CONTENT_BOUNDS : FULL;
  return { ...base, background: fullSlide ? { type: "color", value: "#000000" } : (preset || dailySlots) ? { type: "theme" } : { type: "color", value: "#FFFFFF" },
    elements: fullSlide || preset ? [] : [{ id: "bni-title-accent", type: "rect", bbox: box(0.55, 1.025, 1.1, 0.055), fill: { type: "solid", color: "#CF2030" } }],
    slots, meta: { sourceStaticMode: externalPresentation ? "overlay" : "replace", managedLayout: { catalogId: choice.id, category: choice.category, variant: choice.variant, chromeMode: fullSlide ? "none" : "reserved", contentBounds: { ...contentBounds } } },
  };
}
