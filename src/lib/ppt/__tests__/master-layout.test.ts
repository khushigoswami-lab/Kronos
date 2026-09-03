import { describe, it, expect } from "vitest";
import {
  masterLayoutDocumentSchema,
  slotKindsIn,
  slotsOfKind,
  SLIDE_W_INCHES,
  SLIDE_H_INCHES,
  type MasterLayoutDocument,
} from "../master-layout";
import {
  TEMPLATE_KEYS,
  TEMPLATE_SLOT_SCHEMA,
  TIER_C_TEMPLATES,
  isLayoutCompatible,
  compatibleTemplatesFor,
  missingRequiredSlots,
} from "../template-slots";
import { defaultLayoutDocument, defaultLayoutName } from "../layout-defaults";

const minimalDoc = (slots: MasterLayoutDocument["slots"] = []): MasterLayoutDocument => ({
  version: 1,
  size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots,
});

describe("masterLayoutDocumentSchema", () => {
  it("accepts a minimal valid document", () => {
    const result = masterLayoutDocumentSchema.safeParse(minimalDoc());
    expect(result.success).toBe(true);
  });

  it("rejects documents with the wrong slide size", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      ...minimalDoc(),
      size: { w: 10, h: 7.5, unit: "in" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid hex colors", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      ...minimalDoc(),
      background: { type: "color", value: "not-a-color" },
    });
    expect(result.success).toBe(false);
  });

  it("accepts 6-digit and 8-digit hex with leading hash", () => {
    expect(
      masterLayoutDocumentSchema.safeParse({
        ...minimalDoc(),
        background: { type: "color", value: "#0F172A" },
      }).success,
    ).toBe(true);
    expect(
      masterLayoutDocumentSchema.safeParse({
        ...minimalDoc(),
        background: { type: "color", value: "#0F172AFF" },
      }).success,
    ).toBe(true);
  });

  it("accepts a chapter-theme background", () => {
    expect(
      masterLayoutDocumentSchema.safeParse({
        ...minimalDoc(),
        background: { type: "theme" },
      }).success,
    ).toBe(true);
  });

  it("accepts an image background without assetId while an upload is pending", () => {
    expect(
      masterLayoutDocumentSchema.safeParse({
        ...minimalDoc(),
        background: { type: "image", fit: "cover" },
      }).success,
    ).toBe(true);
  });

  it("accepts an image background with an uploaded assetId", () => {
    expect(
      masterLayoutDocumentSchema.safeParse({
        ...minimalDoc(),
        background: { type: "image", assetId: "uploaded-1", fit: "contain" },
      }).success,
    ).toBe(true);
  });

  it("validates a photo_grid slot with photoShape", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "photo_grid",
        bbox: { x: 0.5, y: 1.5, w: 12, h: 4 },
        photoShape: "circle",
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("rejects unknown photoShape values", () => {
    const doc = {
      ...minimalDoc(),
      slots: [
        {
          id: "s1",
          kind: "photo_grid",
          bbox: { x: 0.5, y: 1.5, w: 12, h: 4 },
          photoShape: "pentagon",
        },
      ],
    };
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it("accepts an optional text override on a title slot", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        text: "Welcome to Kronos",
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("rejects a title slot text override longer than 500 characters", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        text: "x".repeat(501),
      },
    ]);
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it("accepts an optional verticalAlign on a title slot and round-trips it", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "title",
        bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#0F172A" },
        align: "center",
        verticalAlign: "bottom",
      },
    ]);
    const result = masterLayoutDocumentSchema.safeParse(doc);
    expect(result.success).toBe(true);
    if (result.success) {
      const slot = result.data.slots[0] as { verticalAlign?: string };
      expect(slot.verticalAlign).toBe("bottom");
    }
  });

  it("preserves admin-given slot label", () => {
    const doc = minimalDoc([
      {
        id: "s1",
        kind: "body",
        label: "Member of week box",
        bbox: { x: 1, y: 2, w: 5, h: 3 },
      },
    ]);
    const parsed = masterLayoutDocumentSchema.parse(doc);
    expect(parsed.slots[0].kind).toBe("body");
    if (parsed.slots[0].kind === "body") {
      expect(parsed.slots[0].label).toBe("Member of week box");
    }
  });

  it("validates each element type via discriminated union", () => {
    const doc: MasterLayoutDocument = {
      ...minimalDoc(),
      elements: [
        {
          id: "e1",
          type: "rect",
          bbox: { x: 0, y: 0, w: 1, h: 1 },
          fill: { type: "solid", color: "#FF0000" },
        },
        {
          id: "e2",
          type: "text",
          bbox: { x: 0, y: 1, w: 5, h: 0.5 },
          text: "Header",
          font: { family: "Manrope", size: 24, weight: 700, color: "#000000" },
          align: "center",
          verticalAlign: "middle",
        },
        {
          id: "e3",
          type: "line",
          from: { x: 0, y: 1.2 },
          to: { x: 13, y: 1.2 },
          stroke: { color: "#999999", width: 1 },
        },
      ],
    };
    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });
});

describe("slotKindsIn / slotsOfKind", () => {
  it("returns the unique set of slot kinds in the document", () => {
    const doc = minimalDoc([
      { id: "1", kind: "title", bbox: { x: 0, y: 0, w: 5, h: 1 }, defaultFont: { family: "X", size: 24, weight: 700, color: "#000" }, align: "center" },
      { id: "2", kind: "body", bbox: { x: 0, y: 1, w: 5, h: 1 } },
      { id: "3", kind: "body", bbox: { x: 0, y: 2, w: 5, h: 1 } },
    ]);
    const kinds = slotKindsIn(doc);
    expect(kinds.size).toBe(2);
    expect(kinds.has("title")).toBe(true);
    expect(kinds.has("body")).toBe(true);
  });

  it("slotsOfKind returns ordered subset preserving insertion order", () => {
    const doc = minimalDoc([
      { id: "b1", kind: "body", bbox: { x: 0, y: 0, w: 1, h: 1 } },
      { id: "t1", kind: "title", bbox: { x: 0, y: 1, w: 1, h: 1 }, defaultFont: { family: "X", size: 24, weight: 700, color: "#000" }, align: "center" },
      { id: "b2", kind: "body", bbox: { x: 0, y: 2, w: 1, h: 1 } },
    ]);
    const bodies = slotsOfKind(doc, "body");
    expect(bodies.map((s) => s.id)).toEqual(["b1", "b2"]);
  });
});

describe("template-slots compatibility", () => {
  it("isLayoutCompatible: passes when all required slot kinds present", () => {
    const doc = minimalDoc([
      {
        id: "p",
        kind: "photo_grid",
        bbox: { x: 0, y: 0, w: 10, h: 4 },
        photoShape: "pill",
      },
      {
        id: "n",
        kind: "names",
        bbox: { x: 0, y: 4, w: 10, h: 1 },
        defaultFont: { family: "X", size: 18, weight: 400, color: "#000" },
        align: "center",
      },
    ]);
    expect(isLayoutCompatible(doc, "multi_person")).toBe(true);
    expect(isLayoutCompatible(doc, "single_person")).toBe(true);
  });

  it("isLayoutCompatible: fails when required slot missing", () => {
    const doc = minimalDoc([
      {
        id: "p",
        kind: "photo_grid",
        bbox: { x: 0, y: 0, w: 10, h: 4 },
        photoShape: "pill",
      },
    ]);
    expect(isLayoutCompatible(doc, "multi_person")).toBe(false); // missing names
  });

  it("isLayoutCompatible: weekly_presentation now needs photo_grid + names", () => {
    // MR-2b shifted weekly_presentation from "4 body slots" to "photo + name"
    // (named-contract schema). Stat / company / category / next_presenter
    // boxes are optional body slots placed by name, not by index order.
    const justBody = minimalDoc([
      { id: "b1", kind: "body", bbox: { x: 0, y: 0, w: 5, h: 1 } },
    ]);
    const photoAndName = minimalDoc([
      {
        id: "p",
        kind: "photo_grid",
        bbox: { x: 0, y: 0, w: 5, h: 4 },
        photoShape: "pill",
      },
      {
        id: "n",
        kind: "names",
        bbox: { x: 5, y: 0, w: 5, h: 1 },
        defaultFont: { family: "X", size: 18, weight: 400, color: "#000" },
        align: "center",
      },
    ]);
    expect(isLayoutCompatible(justBody, "weekly_presentation")).toBe(false);
    expect(isLayoutCompatible(photoAndName, "weekly_presentation")).toBe(true);
  });

  it("isLayoutCompatible: tier C accepts any document (no required slots)", () => {
    const doc = minimalDoc();
    for (const t of TIER_C_TEMPLATES) {
      expect(isLayoutCompatible(doc, t)).toBe(true);
    }
  });

  it("missingRequiredSlots: reports the named-contract requireds", () => {
    const empty = minimalDoc([]);
    const missing = missingRequiredSlots(empty, "weekly_presentation");
    // Order doesn't matter for compatibility — sort for stable assert.
    expect([...missing].sort()).toEqual(["names", "photo_grid"]);
  });

  it("compatibleTemplatesFor: hits the right subset", () => {
    const photoLayout = minimalDoc([
      {
        id: "p",
        kind: "photo_grid",
        bbox: { x: 0, y: 0, w: 10, h: 4 },
        photoShape: "rect",
      },
      {
        id: "n",
        kind: "names",
        bbox: { x: 0, y: 4, w: 10, h: 1 },
        defaultFont: { family: "X", size: 18, weight: 400, color: "#000" },
        align: "center",
      },
    ]);
    const compat = new Set(compatibleTemplatesFor(photoLayout));
    expect(compat.has("multi_person")).toBe(true);
    expect(compat.has("single_person")).toBe(true);
    expect(compat.has("sponsor")).toBe(true);
    expect(compat.has("stats")).toBe(false); // needs title + body
    expect(compat.has("welcome")).toBe(false); // needs body
    // After MR-2b weekly_presentation requires photo_grid + names (not 4 body
    // slots) — and this layout supplies both, so it IS compatible now.
    expect(compat.has("weekly_presentation")).toBe(true);
  });
});

describe("layout-defaults factory", () => {
  it("produces a valid document for every templateKey", () => {
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      const result = masterLayoutDocumentSchema.safeParse(doc);
      if (!result.success) {
        // Surface the templateKey in the error if any
        throw new Error(
          `defaultLayoutDocument(${key}) produced an invalid document: ${JSON.stringify(result.error.issues)}`,
        );
      }
    }
  });

  it("blank-factory defaults are compatible iff the templateKey requires zero slots", () => {
    // After the blank-factory pivot, the bootstrapped row is a starting
    // canvas — the admin builds the required slots themselves. So a
    // blank doc is compatible only with templateKeys whose schema has
    // no required slots (Tier C plus referrals_testimonials, which
    // also has zero requireds post-MR-2b). Compatibility for the
    // slide-manager dropdown is enforced at READ time, not factory time.
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      const expected = TEMPLATE_SLOT_SCHEMA[key].required.length === 0;
      expect(isLayoutCompatible(doc, key)).toBe(expected);
    }
  });

  it("Tier C defaults have zero slots (chrome only)", () => {
    for (const t of TIER_C_TEMPLATES) {
      const doc = defaultLayoutDocument(t);
      expect(doc.slots.length).toBe(0);
    }
  });

  it("every default is truly blank — no chrome elements, white background", () => {
    // Truly-blank pivot: admin uploads/places kronos chrome themselves
    // via the asset library, like a fresh PowerPoint deck.
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      expect(doc.elements).toHaveLength(0);
      expect(doc.background.type).toBe("color");
      if (doc.background.type === "color") {
        expect(doc.background.value).toBe("#FFFFFF");
      }
    }
  });

  it("defaultLayoutName is stable per templateKey", () => {
    expect(defaultLayoutName("multi_person")).toBe("Default — multi_person");
    expect(defaultLayoutName("welcome")).toBe("Default — welcome");
  });

  it("required-slot bboxes lie within slide bounds", () => {
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      for (const slot of doc.slots) {
        expect(slot.bbox.x).toBeGreaterThanOrEqual(0);
        expect(slot.bbox.y).toBeGreaterThanOrEqual(0);
        expect(slot.bbox.x + slot.bbox.w).toBeLessThanOrEqual(SLIDE_W_INCHES + 0.001);
        expect(slot.bbox.y + slot.bbox.h).toBeLessThanOrEqual(SLIDE_H_INCHES + 0.001);
      }
    }
  });
});

describe("TEMPLATE_SLOT_SCHEMA coverage", () => {
  it("matches the keys in TEMPLATE_MAP (ppt-service/slide_templates.py) + mentor_card", () => {
    expect(TEMPLATE_KEYS.length).toBe(27);
  });

  it("every templateKey has a schema entry with arrays for required + optional", () => {
    for (const key of TEMPLATE_KEYS) {
      const schema = TEMPLATE_SLOT_SCHEMA[key];
      expect(Array.isArray(schema.required)).toBe(true);
      expect(Array.isArray(schema.optional)).toBe(true);
    }
  });

  it("Tier C templates have no required slots", () => {
    for (const t of TIER_C_TEMPLATES) {
      expect(TEMPLATE_SLOT_SCHEMA[t].required.length).toBe(0);
    }
  });
});
