import { describe, expect, it } from "vitest";
import { defaultLayoutDocument } from "../layout-defaults";
import type { TemplateKey } from "../template-slots";
import {
  MEMBER_CARD_SAFE_CONTENT_BOUNDS,
  resolveMemberCardFramePolicy,
} from "../member-card-layouts";

const canonicalFields = {
  single_person: ["title", "photo", "name", "category", "company", "role"],
  multi_person: ["title", "member_cards"],
  presenter_card: ["title", "photo", "name", "category", "company"],
  sponsor_card: ["title", "photo", "name", "subtitle"],
  champions_auto: ["title", "photos", "names", "subtitles"],
  visitor_welcome: ["title", "visitors"],
  speaker_rotation: ["title", "launchpad", "slots"],
  big_value: ["title", "label", "value"],
  core_values: ["title", "values"],
  member_stats: ["name", "company", "stats"],
  renewal_columns: ["title", "subtitle", "col1_header", "col1_names", "col2_header", "col2_names", "col3_header", "col3_names"],
  investment_card: ["title", "left_header", "left_items", "right_header", "right_items"],
  i_have: [],
  external_pptx: [],
  welcome: ["chapter_name", "meeting_details", "tagline"],
  stats: ["title", "stats"],
  person_stats: ["title", "photo", "stats"],
  ethics: ["title", "items", "footnote"],
  text_content: ["title", "content"],
  quote: ["title", "content"],
  sponsor: ["title", "photo", "logo", "sponsor_name", "company_name"],
  champion: ["title", "photo", "name", "achievement"],
  weekly_presentation: ["title", "photo", "name", "company", "business_type", "next_presenter", "timer", "video_path", "member_intro_media", "company_logo"],
  referrals_testimonials: ["title", "photo", "name", "company", "business_type", "next_presenter", "timer", "video_path", "member_intro_media", "referrals", "one_to_ones", "ceus"],
  video: ["title", "subtitle", "video_path"],
  image_slide: ["title", "subtitle", "image"],
  title_only: ["title", "subtitle"],
  // These legacy keys are not in the selected-renderer capability catalog;
  // a generic factory must not invent field bindings for them.
  side_by_side: ["title", "photo", "name", "role"],
  mentor_card: ["title", "photos", "names", "subtitle", "company"],
  sponsor_video_sequence: [],
} as const;

type CurrentFactoryTemplate = keyof typeof canonicalFields;

function documentFor(templateKey: CurrentFactoryTemplate) {
  return defaultLayoutDocument(templateKey as TemplateKey);
}

describe("current template layout factory", () => {
  it("uses one atomic member-card region for new member-grid masters", () => {
    const doc = documentFor("multi_person");
    const memberCards = doc.slots.find((slot) => slot.kind === "member_card_grid");
    expect(memberCards).toMatchObject({
      name: "member_cards",
      kind: "member_card_grid",
      bbox: MEMBER_CARD_SAFE_CONTENT_BOUNDS,
      detailMode: "assignment",
      capacity: 4,
      framePolicy: expect.objectContaining({
        version: "member_card_grid.v1",
        coordinateSpace: "card_fraction",
        detailMode: "assignment",
        capacity: 4,
      }),
    });
    expect(memberCards?.kind === "member_card_grid" && memberCards.framePolicy).toEqual(
      resolveMemberCardFramePolicy("assignment"),
    );
    expect(memberCards?.kind === "member_card_grid" && memberCards.framePolicy).toMatchObject({
      contentProfile: "member_identity",
      primaryDetail: { field: "category" },
      secondaryDetail: { field: "company" },
    });
    expect(doc.slots.some((slot) => slot.kind === "photo_grid" || slot.kind === "names")).toBe(false);
  });
  it("emits the verified current fields and retains the historical editor contracts", () => {
    for (const [templateKey, fields] of Object.entries(canonicalFields) as [CurrentFactoryTemplate, readonly string[]][]) {
      const document = documentFor(templateKey);
      const names = document.slots.map((slot) => slot.name);
      expect(names, templateKey).toEqual(fields);
      expect(document.elements, `${templateKey} must not seed static assets`).toEqual([]);
      expect(new Set(names).size, `${templateKey} duplicate field binding`).toBe(names.length);
    }
  });

  it("uses canonical presenter, champion, sponsor, welcome, and weekly bindings instead of stale aliases", () => {
    expect(documentFor("presenter_card").slots.map((slot) => slot.name)).toContain("company");
    expect(documentFor("presenter_card").slots.map((slot) => slot.name)).toContain("category");
    expect(documentFor("champion").slots.map((slot) => slot.name)).toContain("achievement");
    expect(documentFor("sponsor_card").slots.map((slot) => slot.name)).toContain("subtitle");
    expect(documentFor("sponsor").slots.map((slot) => slot.name)).toContain("company_name");
    expect(documentFor("sponsor").slots.map((slot) => slot.name)).toContain("sponsor_name");
    expect(documentFor("welcome").slots.map((slot) => slot.name)).toContain("chapter_name");
    expect(documentFor("welcome").slots.map((slot) => slot.name)).toContain("meeting_details");
    expect(documentFor("weekly_presentation").slots.map((slot) => slot.name)).toContain("business_type");
    expect(documentFor("weekly_presentation").slots.map((slot) => slot.name)).toContain("member_intro_media");
  });

  it("keeps i_have empty and makes image and video dynamic slots without seeded media assets", () => {
    expect(documentFor("i_have").slots).toEqual([]);

    const image = documentFor("image_slide").slots.find((slot) => slot.name === "image");
    expect(image).toMatchObject({ kind: "photo_grid", mediaType: "image" });

    const videoDocument = documentFor("video");
    const video = videoDocument.slots.find((slot) => slot.name === "video_path");
    expect(video).toMatchObject({
      kind: "photo_grid",
      mediaType: "video",
      mediaFit: "stretch",
      emptyState: { type: "solid", color: "#000000" },
    });
    expect(videoDocument.elements.some((element) => "assetId" in element && element.assetId === "video.mp4")).toBe(false);
  });
});
