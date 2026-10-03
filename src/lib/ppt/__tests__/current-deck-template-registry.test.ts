import { describe, expect, it } from "vitest";
import { isLayoutCompatible, missingRequiredSlots, TEMPLATE_KEYS, TEMPLATE_SLOT_SCHEMA } from "../template-slots";
import { TEMPLATE_FIELDS } from "../template-fields";
import { masterLayoutDocumentSchema } from "../master-layout";

const currentDeckKeys = ["welcome", "video", "single_person", "sponsor_card", "multi_person", "big_value", "visitor_welcome", "stats", "person_stats", "core_values", "external_pptx", "champions_auto", "title_only", "ethics", "text_content", "speaker_rotation", "presenter_card", "i_have", "referrals_testimonials", "investment_card", "renewal_columns", "quote"];

describe("actual current-deck template registry", () => {
  it.each(currentDeckKeys)("exposes %s in the editor with named dynamic fields", (key) => {
    expect(TEMPLATE_KEYS).toContain(key);
    expect(TEMPLATE_FIELDS[key as keyof typeof TEMPLATE_FIELDS]).toBeDefined();
  });

  it("models the actual visitor table without requiring an unavailable visitor photo", () => {
    expect(TEMPLATE_SLOT_SCHEMA.visitor_welcome.required).not.toContain("photo_grid");
    expect(TEMPLATE_FIELDS.visitor_welcome.some((field) => field.name === "visitors" && field.kind === "body")).toBe(true);
  });

  it("does not require a separate name which the person-stats builder never emits", () => {
    expect(TEMPLATE_SLOT_SCHEMA.person_stats.required).not.toContain("names");
  });

  it("requires the actual member-stats content and presenter name without fictional fields", () => {
    expect(TEMPLATE_SLOT_SCHEMA.member_stats.required).not.toContain("photo_grid");
    expect(TEMPLATE_SLOT_SCHEMA.presenter_card.required).not.toContain("subtitle");
    expect(TEMPLATE_SLOT_SCHEMA.image_slide.required).toContain("photo_grid");
    expect(TEMPLATE_SLOT_SCHEMA.image_slide.required).not.toContain("body");
  });

  it("accepts a native mixed name and role group without requiring a uniform font", () => {
    const doc = masterLayoutDocumentSchema.parse({ version: 1, templateKey: "multi_person", size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "theme" }, elements: [], slots: [
        { id: "photos", kind: "photo_grid", name: "photos", photoShape: "rect", bbox: { x: 1, y: 1, w: 10, h: 3 } },
        { id: "names", kind: "body", name: "names", bbox: { x: 1, y: 4, w: 10, h: 1 } },
      ] });
    expect(isLayoutCompatible(doc, "multi_person")).toBe(true);
    expect(missingRequiredSlots(doc, "multi_person")).toEqual([]);
    expect(doc.slots[1]).not.toHaveProperty("defaultFont");
    expect(isLayoutCompatible(doc, "single_person")).toBe(false);
  });

  it("round trips the reviewed static composition choice and rejects unknown choices", () => {
    const doc = { version: 1, templateKey: "i_have", size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" },
      elements: [], slots: [], meta: { sourceStaticMode: "replace" } };
    expect(masterLayoutDocumentSchema.parse(doc).meta?.sourceStaticMode).toBe("replace");
    expect(masterLayoutDocumentSchema.safeParse({ ...doc, meta: { sourceStaticMode: "unknown" } }).success).toBe(false);
  });

  it("rejects incompatible static replacements, invented fields and empty media geometry", () => {
    const base = { version: 1 as const, size: { w: 13.333 as const, h: 7.5 as const, unit: "in" as const },
      background: { type: "theme" as const }, elements: [], slots: [] };
    expect(masterLayoutDocumentSchema.safeParse({ ...base, templateKey: "external_pptx", meta: { sourceStaticMode: "replace" } }).success).toBe(false);
    const body = { id: "invented", kind: "body" as const, name: "invented", bbox: { x: 1, y: 1, w: 1, h: 1 } };
    expect(isLayoutCompatible({ ...base, templateKey: "i_have", slots: [body] }, "i_have")).toBe(false);
    const photo = { id: "photos", kind: "photo_grid" as const, name: "invented", photoShape: "rect" as const, bbox: { x: 1, y: 1, w: 1, h: 1 } };
    expect(isLayoutCompatible({ ...base, templateKey: "multi_person", slots: [photo, { ...body, name: "names" }] }, "multi_person")).toBe(false);
    for (const name of ["member_intro_media", "product_media", "video_path", "image"]) {
      expect(masterLayoutDocumentSchema.safeParse({ ...base, slots: [{ ...photo, name, bbox: { x: 1, y: 1, w: 0, h: 1 } }] }).success).toBe(false);
    }
    expect(isLayoutCompatible({ ...base, templateKey: "sponsor", slots: [
      { ...photo, name: "photo" }, { ...body, name: "sponsor_name" },
    ] }, "sponsor")).toBe(true);
  });

  it("rejects duplicate named positions and conflicting image aliases before selection", () => {
    const base = { version: 1 as const, size: { w: 13.333 as const, h: 7.5 as const, unit: "in" as const },
      background: { type: "theme" as const }, elements: [], templateKey: "image_slide" };
    const photo = { id: "image", kind: "photo_grid" as const, name: "image", photoShape: "rect" as const, bbox: { x: 1, y: 1, w: 1, h: 1 } };
    expect(isLayoutCompatible({ ...base, slots: [photo, { ...photo, id: "image2" }] }, "image_slide")).toBe(false);
    expect(isLayoutCompatible({ ...base, slots: [photo, { ...photo, id: "image2", name: "image_path" }] }, "image_slide")).toBe(false);
    expect(isLayoutCompatible({ ...base, slots: [{ ...photo, name: "image_path" }] }, "image_slide")).toBe(true);
  });
});
