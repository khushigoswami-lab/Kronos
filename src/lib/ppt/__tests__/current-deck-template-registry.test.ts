import { describe, expect, it } from "vitest";
import { isLayoutCompatible, missingRequiredSlots, TEMPLATE_KEYS, TEMPLATE_SLOT_SCHEMA } from "../template-slots";
import { TEMPLATE_FIELDS } from "../template-fields";
import { masterLayoutDocumentSchema } from "../master-layout";
import { createMasterLayoutSchema, updateMasterLayoutSchema } from "../../validations/master-layout";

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

  it("rejects invalid documents at both create and update admission", () => {
    const base = { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [], templateKey: "image_slide" };
    const image = { id: "image", kind: "photo_grid", name: "image", photoShape: "rect", bbox: { x: 1, y: 1, w: 1, h: 1 } };
    const invalid = [
      { ...base, slots: [image, { ...image, id: "duplicate" }] },
      { ...base, slots: [{ ...image, name: "invented" }] },
      { ...base, slots: [image, { ...image, id: "alias", name: "photo" }] },
      { ...base, templateKey: "i_have", slots: [image] },
      { ...base, templateKey: "external_pptx", slots: [image] },
    ];
    for (const document of invalid) {
      expect(createMasterLayoutSchema.safeParse({ name: "Controlled invalid master", document }).success).toBe(false);
      expect(updateMasterLayoutSchema.safeParse({ document }).success).toBe(false);
    }
    const legacy = { ...base, templateKey: undefined, slots: [image, { ...image, id: "legacy", name: "custom_field" }] };
    expect(createMasterLayoutSchema.safeParse({ name: "Legacy custom master", document: legacy }).success).toBe(true);
  });

  it("retains native fallback geometry through save while rejecting malformed seeds", () => {
    const bbox = { x: 1, y: 1, w: 5, h: 3 };
    const doc = { version: 1, templateKey: "ethics", size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [],
      slots: [{ id: "items", name: "items", kind: "body", bbox, nativeGeometrySeed: bbox }] };
    expect(masterLayoutDocumentSchema.parse(doc).slots[0]).toHaveProperty("nativeGeometrySeed", bbox);
    expect(masterLayoutDocumentSchema.safeParse({ ...doc, slots: [{ ...doc.slots[0], nativeGeometrySeed: { ...bbox, w: -1 } }] }).success).toBe(false);
  });

  it("advertises only fields emitted by the side-by-side source builder", () => {
    expect(TEMPLATE_FIELDS.side_by_side.map((field) => field.name)).toEqual(["title", "photo", "name", "role"]);
    const document = { version: 1, templateKey: "side_by_side", size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [],
      slots: [{ id: "logo", name: "logo", kind: "logo", bbox: { x: 1, y: 1, w: 1, h: 1 } }] };
    expect(createMasterLayoutSchema.safeParse({ name: "Unsupported logo", document }).success).toBe(false);
  });

  it("rejects unknown declared renderers and media fields saved as text", () => {
    const base = { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [] };
    for (const document of [
      { ...base, templateKey: "unregistered_template", slots: [] },
      { ...base, templateKey: "single_person", slots: [{ id: "photo", name: "photo", kind: "body", bbox: { x: 1, y: 1, w: 2, h: 2 } }] },
    ]) {
      expect(createMasterLayoutSchema.safeParse({ name: "Invalid renderer fields", document }).success).toBe(false);
      expect(updateMasterLayoutSchema.safeParse({ document }).success).toBe(false);
    }
  });

  it("accepts captured text kinds and partial positioned fields while other source content retains native flow", () => {
    const base = { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [] };
    const documents = [
      { ...base, templateKey: "title_only", slots: [{ id: "title", name: "title", kind: "body", bbox: { x: 1, y: 1, w: 8, h: 1 } }] },
      { ...base, templateKey: "single_person", slots: [{ id: "photo", name: "photo", kind: "photo_grid", photoShape: "rect", bbox: { x: 1, y: 1, w: 3, h: 4 } }] },
    ];
    for (const input of documents) {
      const document = createMasterLayoutSchema.parse({ name: "Captured current variant", document: input }).document!;
      expect(isLayoutCompatible(document, input.templateKey as "title_only" | "single_person")).toBe(true);
    }
  });
});
