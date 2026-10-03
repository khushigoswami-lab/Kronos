import { describe, expect, it } from "vitest";
import { defaultLayoutDocument } from "../layout-defaults";
import { masterLayoutDocumentSchema } from "../master-layout";
import { TEMPLATE_FIELDS } from "../template-fields";

describe("weekly member-intro media layout", () => {
  it("provides a named cover-fit region separate from portrait and member text", () => {
    const doc = defaultLayoutDocument("weekly_presentation");
    const media = doc.slots.find((slot) => slot.name === "member_intro_media");
    const portrait = doc.slots.find((slot) => slot.name === "photo")!;
    const company = doc.slots.find((slot) => slot.name === "company")!;
    const next = doc.slots.find((slot) => slot.name === "next_presenter")!;

    expect(media).toMatchObject({ kind: "photo_grid", mediaFit: "cover" });
    expect(media!.bbox.x).toBeGreaterThanOrEqual(portrait.bbox.x + portrait.bbox.w);
    expect(media!.bbox.y).toBeGreaterThanOrEqual(company.bbox.y + company.bbox.h);
    expect(media!.bbox.y + media!.bbox.h).toBeLessThanOrEqual(next.bbox.y);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("rejects a zero-sized canonical member-intro region while retaining existing layouts", () => {
    const doc = defaultLayoutDocument("weekly_presentation");
    const media = doc.slots.find((slot) => slot.name === "member_intro_media")!;
    media.bbox.w = 0;

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
    expect(TEMPLATE_FIELDS.weekly_presentation).toContainEqual({
      name: "member_intro_media",
      kind: "photo_grid",
      required: false,
      label: "Member intro media",
    });
  });
});
