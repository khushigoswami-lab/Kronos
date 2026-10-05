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
  background: { type: "theme" },
  elements: [],
  slots,
});

const memberCardFramePolicy = (
  detailMode: "assignment" | "company" | "category" | "name_only" = "assignment",
  capacity = 4,
) => ({
  version: "member_card_grid.v1" as const,
  coordinateSpace: "card_fraction" as const,
  detailMode,
  capacity,
  ...(detailMode === "assignment" ? { contentProfile: "member_identity" as const } : {}),
  portrait: {
    frame: { x: 0.05, y: 0.1, w: 0.3, h: 0.4 },
    crop: "cover" as const,
  },
  name: {
    field: "name" as const,
    frame: { x: 0.4, y: 0.1, w: 0.55, h: 0.15 },
    fit: {
      maxLines: 2,
      preferredFontSizePt: 14,
      minFontSizePt: 10,
      overflow: "shrink_then_clamp" as const,
      horizontalAlign: "left" as const,
      verticalAlign: "middle" as const,
    },
  },
  ...(detailMode === "name_only" ? {} : {
    primaryDetail: {
      field: detailMode === "assignment" ? "category" as const : detailMode,
      frame: { x: 0.4, y: 0.3, w: 0.55, h: 0.15 },
      fit: {
        maxLines: 2,
        preferredFontSizePt: 12,
        minFontSizePt: 9,
        overflow: "shrink_then_clamp" as const,
        horizontalAlign: "left" as const,
        verticalAlign: "top" as const,
      },
    },
  }),
  ...(detailMode === "assignment" ? {
    secondaryDetail: {
      field: "company" as const,
      frame: { x: 0.4, y: 0.5, w: 0.55, h: 0.15 },
      fit: {
        maxLines: 2,
        preferredFontSizePt: 11,
        minFontSizePt: 8,
        overflow: "shrink_then_clamp" as const,
        horizontalAlign: "left" as const,
        verticalAlign: "top" as const,
      },
    },
  } : {}),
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

  it("accepts an atomic member-card grid with semantic details and capacity", () => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode: "company",
          capacity: 6,
          framePolicy: memberCardFramePolicy("company", 6),
          nameFont: { family: "Calibri", size: 18, weight: 700, color: "#0F172A" },
          detailFont: { family: "Calibri", size: 12, weight: 400, color: "#334155" },
          align: "center",
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("requires category and company inside every four-card assignment master", () => {
    const profilePolicy = memberCardFramePolicy("assignment", 4);
    profilePolicy.primaryDetail = { ...profilePolicy.primaryDetail!, field: "category" };
    const valid = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode: "assignment",
        capacity: 4,
        framePolicy: profilePolicy,
      }],
    };

    expect(masterLayoutDocumentSchema.safeParse(valid).success).toBe(true);

    const oldAssignmentField = {
      ...valid,
      slots: valid.slots.map((slot) => ({
        ...slot,
        framePolicy: {
          ...slot.framePolicy,
          primaryDetail: { ...slot.framePolicy.primaryDetail, field: "assignment" as const },
        },
      })),
    };
    expect(masterLayoutDocumentSchema.safeParse(oldAssignmentField).success).toBe(false);
  });

  it("keeps existing four-card assignment masters valid without a data rewrite", () => {
    const memberIdentityPolicy = memberCardFramePolicy("assignment", 4);
    const { contentProfile: _memberIdentityProfile, ...legacyFields } = memberIdentityPolicy;
    const legacyPolicy = {
      ...legacyFields,
      primaryDetail: { ...memberIdentityPolicy.primaryDetail!, field: "assignment" as const },
    };
    const legacyDocument = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode: "assignment",
        capacity: 4,
        framePolicy: legacyPolicy,
      }],
    };

    expect(masterLayoutDocumentSchema.safeParse(legacyDocument).success).toBe(true);
  });

  it.each([
    ["assignment", 4],
    ["company", 6],
    ["category", 1],
    ["name_only", 8],
  ] as const)("accepts the %s card detail mode at capacity %i", (detailMode, capacity) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode,
          capacity,
          framePolicy: memberCardFramePolicy(detailMode, capacity),
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it.each([0, 9])("rejects member-card capacities outside the supported range: %i", (capacity) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode: "name_only",
          capacity,
          framePolicy: memberCardFramePolicy("name_only", capacity),
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it.each([
    ["assignment", 5],
    ["company", 7],
    ["category", 7],
  ] as const)("rejects %s cards above their design capacity: %i", (detailMode, capacity) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode,
          capacity,
          framePolicy: memberCardFramePolicy(detailMode, capacity),
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it("rejects a member-card grid mixed with legacy independently-positioned photos", () => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode: "assignment",
          capacity: 4,
          framePolicy: memberCardFramePolicy("assignment", 4),
        },
        {
          id: "legacy-photos",
          name: "photos",
          kind: "photo_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it("preserves the legacy multi-person photo and text-slot master", () => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [
        {
          id: "legacy-photos",
          name: "photos",
          kind: "photo_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 4.2 },
          photoShape: "rounded_rect",
        },
        {
          id: "legacy-names",
          name: "names",
          kind: "body",
          bbox: { x: 0.75, y: 5.7, w: 11.833, h: 0.8 },
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it("requires and retains the serialized member-card frame policy", () => {
    const framePolicy = memberCardFramePolicy("assignment", 4);
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode: "assignment",
        capacity: 4,
        framePolicy,
      }],
    };

    const result = masterLayoutDocumentSchema.safeParse(doc);
    expect(result.success).toBe(true);
    if (!result.success) throw new Error("Expected a valid frame-policy document");
    expect(result.data.slots[0]).toMatchObject({ framePolicy });
  });

  it.each([
    ["a frame outside the card", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      portrait: { ...policy.portrait, frame: { ...policy.portrait.frame, x: -0.01 } },
    })],
    ["overlapping child frames", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      name: { ...policy.name, frame: { ...policy.portrait.frame } },
    })],
    ["an invalid text fit", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      name: { ...policy.name, fit: { ...policy.name.fit, maxLines: 0 } },
    })],
    ["a slot/policy mode mismatch", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      detailMode: "company" as const,
    })],
    ["a slot/policy capacity mismatch", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      capacity: 3,
    })],
  ])("rejects a member-card grid with %s", (_reason, changePolicy) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode: "assignment",
        capacity: 4,
        framePolicy: changePolicy(memberCardFramePolicy("assignment", 4)),
      }],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it.each([
    ["assignment without its company secondary detail", "assignment", 4, () => {
      const policy = memberCardFramePolicy("assignment", 4);
      return { ...policy, secondaryDetail: undefined };
    }],
    ["assignment with a non-category primary detail", "assignment", 4, () => {
      const policy = memberCardFramePolicy("assignment", 4);
      return { ...policy, primaryDetail: { ...policy.primaryDetail!, field: "assignment" as const } };
    }],
    ["assignment with a non-company secondary detail", "assignment", 4, () => {
      const policy = memberCardFramePolicy("assignment", 4);
      return { ...policy, secondaryDetail: { ...policy.secondaryDetail!, field: "category" as const } };
    }],
    ["company without its company primary detail", "company", 6, () => {
      const policy = memberCardFramePolicy("company", 6);
      return { ...policy, primaryDetail: undefined };
    }],
    ["company with a secondary detail", "company", 6, () => {
      const policy = memberCardFramePolicy("company", 6);
      return { ...policy, secondaryDetail: memberCardFramePolicy("assignment", 4).secondaryDetail };
    }],
    ["category with a company primary detail", "category", 6, () => {
      const policy = memberCardFramePolicy("category", 6);
      return { ...policy, primaryDetail: { ...policy.primaryDetail!, field: "company" as const } };
    }],
    ["category with a secondary detail", "category", 6, () => {
      const policy = memberCardFramePolicy("category", 6);
      return { ...policy, secondaryDetail: memberCardFramePolicy("assignment", 4).secondaryDetail };
    }],
    ["name-only cards with a detail frame", "name_only", 8, () => {
      const policy = memberCardFramePolicy("name_only", 8);
      return { ...policy, primaryDetail: memberCardFramePolicy("company", 6).primaryDetail };
    }],
    ["name-only cards with a secondary detail frame", "name_only", 8, () => {
      const policy = memberCardFramePolicy("name_only", 8);
      return { ...policy, secondaryDetail: memberCardFramePolicy("assignment", 4).secondaryDetail };
    }],
  ])("rejects %s", (_reason, detailMode, capacity, buildPolicy) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode,
        capacity,
        framePolicy: buildPolicy(),
      }],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it.each([
    ["right horizontal alignment", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      name: { ...policy.name, fit: { ...policy.name.fit, horizontalAlign: "right" as const } },
    })],
    ["bottom vertical alignment", (policy: ReturnType<typeof memberCardFramePolicy>) => ({
      ...policy,
      name: { ...policy.name, fit: { ...policy.name.fit, verticalAlign: "bottom" as const } },
    })],
  ])("rejects the renderer-unsupported %s", (_reason, changePolicy) => {
    const doc = {
      ...minimalDoc(),
      templateKey: "multi_person",
      slots: [{
        id: "member-cards",
        name: "member_cards",
        kind: "member_card_grid",
        bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
        photoShape: "rounded_rect",
        detailMode: "assignment",
        capacity: 4,
        framePolicy: changePolicy(memberCardFramePolicy("assignment", 4)),
      }],
    };

    expect(masterLayoutDocumentSchema.safeParse(doc).success).toBe(false);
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

  it("lets a body slot carry align, verticalAlign and a label font", () => {
    const body = {
      id: "stat",
      kind: "body",
      bbox: { x: 9.3, y: 1.5, w: 3, h: 1.15 },
      defaultFont: { family: "Calibri", size: 38, weight: 700, color: "#C8102E" },
      labelFont: { family: "Calibri", size: 14, weight: 400, color: "#333333" },
      align: "center",
      verticalAlign: "top",
    };
    const result = masterLayoutDocumentSchema.safeParse(minimalDoc([body as MasterLayoutDocument["slots"][number]]));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.slots[0]).toMatchObject({
        align: "center",
        verticalAlign: "top",
        labelFont: { family: "Calibri", size: 14, weight: 400, color: "#333333" },
      });
    }
  });

  it("rejects an invalid body slot verticalAlign", () => {
    const result = masterLayoutDocumentSchema.safeParse(minimalDoc([
      {
        id: "stat",
        kind: "body",
        bbox: { x: 1, y: 1, w: 3, h: 1 },
        verticalAlign: "baseline",
      } as unknown as MasterLayoutDocument["slots"][number],
    ]));
    expect(result.success).toBe(false);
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

  it("isLayoutCompatible: accepts the atomic member-card alternative for multi-person grids", () => {
    const doc = {
      ...minimalDoc(),
      slots: [
        {
          id: "member-cards",
          name: "member_cards",
          kind: "member_card_grid",
          bbox: { x: 0.75, y: 1.4, w: 11.833, h: 5.1 },
          photoShape: "rounded_rect",
          detailMode: "assignment",
          capacity: 4,
          framePolicy: memberCardFramePolicy("assignment", 4),
        },
      ],
    } as unknown as MasterLayoutDocument;

    expect(isLayoutCompatible(doc, "multi_person")).toBe(true);
    expect(missingRequiredSlots(doc, "multi_person")).toEqual([]);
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

  it("defaults are compatible with their own templateKey", () => {
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      expect(isLayoutCompatible(doc, key)).toBe(true);
    }
  });

  it("defaults have valid theme background", () => {
    for (const key of TEMPLATE_KEYS) {
      const doc = defaultLayoutDocument(key);
      expect(doc.background.type).toBe("theme");
    }
  });

  it("defaultLayoutName is stable per templateKey", () => {
    expect(defaultLayoutName("multi_person")).toBe("Starter: Sponsors & teams grid");
    expect(defaultLayoutName("welcome")).toBe("Starter: Welcome");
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
  it("covers the registered editor templates including all current-deck families", () => {
    expect(TEMPLATE_KEYS.length).toBe(30);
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
