import { describe, expect, it } from "vitest";
import { MANAGED_LAYOUT_CATALOG, MANAGED_LAYOUT_CATEGORIES, createManagedLayoutDocument, managedLayoutsForTemplate } from "../managed-layout-catalog";
import { masterLayoutDocumentSchema, SLIDE_W_INCHES, SLIDE_H_INCHES } from "../master-layout";
import { TEMPLATE_FIELDS } from "../template-fields";
import { isLayoutCompatible } from "../template-slots";
import { collectDocumentAssetIds } from "../collect-document-asset-ids";
import { resolveManagedLayoutGeometry } from "../managed-layout-geometry";

describe("reusable managed master catalog", () => {
  it("offers every purpose with valid typed, independent documents and no chapter-private assets", () => {
    expect(new Set(MANAGED_LAYOUT_CATALOG.map(entry => entry.category))).toEqual(new Set(MANAGED_LAYOUT_CATEGORIES.map(category => category.id)));
    expect(new Set(MANAGED_LAYOUT_CATALOG.map(entry => entry.id)).size).toBe(MANAGED_LAYOUT_CATALOG.length);
    for (const entry of MANAGED_LAYOUT_CATALOG) {
      const document = createManagedLayoutDocument(entry.id);
      expect(masterLayoutDocumentSchema.safeParse(document).success, entry.id).toBe(true);
      expect(isLayoutCompatible(document, entry.templateKey), entry.id).toBe(true);
      expect(document.slots.every(slot => TEMPLATE_FIELDS[entry.templateKey].some(field => field.name === slot.name)), entry.id).toBe(true);
      expect([...collectDocumentAssetIds(document)], entry.id).toEqual([]);
      expect(createManagedLayoutDocument(entry.id)).not.toBe(document);
      expect(() => resolveManagedLayoutGeometry(document, {headerEnabled:true,headerHeightIn:1,footerEnabled:true,footerHeightIn:0.8})).not.toThrow();
    }
  });

  it("offers the four agreed video choices with actual media fields and isolated compatibility", () => {
    const entries = managedLayoutsForTemplate("video");
    expect(entries.map(entry => entry.variant)).toEqual(["centred", "full-slide", "branded-large", "split"]);
    expect(entries.every(entry => entry.category === "video")).toBe(true);
    const full = createManagedLayoutDocument(entries[1].id);
    expect(full.meta?.managedLayout?.chromeMode).toBe("none");
    expect(full.slots).toHaveLength(1);
    expect(full.slots[0]).toMatchObject({name:"video_path",mediaType:"video",mediaFit:"cover",bbox:{x:0,y:0,w:SLIDE_W_INCHES,h:SLIDE_H_INCHES}});
    const split = createManagedLayoutDocument(entries[3].id);
    const video = split.slots.find(slot => slot.name === "video_path")!;
    const text = split.slots.find(slot => slot.name === "subtitle")!;
    expect(video.bbox.x + video.bbox.w).toBeLessThan(text.bbox.x);
    expect(managedLayoutsForTemplate("champions_auto").every(entry => entry.templateKey === "champions_auto")).toBe(true);
  });

  it("offers the purpose-named card masters with one serialized atomic card policy", () => {
    const expected = [
      { id: "bni-multi-person-assignment-hero", name: "Assignment hero", detailMode: "assignment", capacity: 1, primaryDetail: "assignment", secondaryDetail: "company" },
      { id: "bni-multi-person-assignment-grid", name: "Role & assignment team", detailMode: "assignment", capacity: 8, primaryDetail: "assignment", secondaryDetail: "company" },
      { id: "bni-multi-person-recognition-grid", name: "Recognition grid — category", detailMode: "category", capacity: 8, primaryDetail: "category" },
      { id: "bni-multi-person-recognition-company-grid", name: "Recognition grid — company", detailMode: "company", capacity: 8, primaryDetail: "company" },
      { id: "bni-multi-person-name-only-roster", name: "Name-only roster", detailMode: "name_only", capacity: 8 },
      { id: "bni-multi-person-profile-hero", name: "Member profile hero", detailMode: "company", capacity: 1 },
    ];

    for (const required of expected) {
      expect(MANAGED_LAYOUT_CATALOG).toContainEqual(expect.objectContaining({
        id: required.id,
        name: required.name,
        templateKey: "multi_person",
      }));

      const document = createManagedLayoutDocument(required.id);
      expect(document.slots).toHaveLength(1);
      expect(document.slots[0]).toMatchObject({
        name: "member_cards",
        kind: "member_card_grid",
        detailMode: required.detailMode,
        capacity: required.capacity,
        bbox: { x: 0.66665, y: 1.35, w: 11.9997, h: 4.95 },
        framePolicy: {
          version: "member_card_grid.v1",
          coordinateSpace: "card_fraction",
          detailMode: required.detailMode,
          capacity: required.capacity,
          ...(required.primaryDetail ? { primaryDetail: expect.objectContaining({ field: required.primaryDetail }) } : {}),
          ...(required.secondaryDetail ? { secondaryDetail: expect.objectContaining({ field: required.secondaryDetail }) } : {}),
        },
      });
      expect(document.meta?.managedLayout?.contentBounds).toEqual({ x: 0.66665, y: 1.35, w: 11.9997, h: 4.95 });
    }
  });

  it("keeps the Member identity group catalog choice valid when the default factory uses atomic cards", () => {
    expect(MANAGED_LAYOUT_CATALOG).toContainEqual(expect.objectContaining({
      id: "bni-multi-person-standard",
      name: "Member identity group",
      description: "Up to eight paired portraits and names; assignment settings control the selected details.",
    }));
    const document = createManagedLayoutDocument("bni-multi-person-standard");

    expect(document.slots).toEqual([expect.objectContaining({
      name: "member_cards",
      kind: "member_card_grid",
      detailMode: "assignment",
      capacity: 8,
      bbox: { x: 0.66665, y: 1.35, w: 11.9997, h: 4.95 },
      framePolicy: expect.objectContaining({
        version: "member_card_grid.v1",
        detailMode: "assignment",
        capacity: 8,
        contentProfile: "member_identity",
        primaryDetail: expect.objectContaining({ field: "category" }),
        secondaryDetail: expect.objectContaining({ field: "company" }),
      }),
    })]);
    expect(masterLayoutDocumentSchema.safeParse(document).success).toBe(true);
    expect(isLayoutCompatible(document, "multi_person")).toBe(true);
  });

  it("makes the category and company eight-card recognition masters selectable from the multi-person catalog", () => {
    expect(managedLayoutsForTemplate("multi_person").map(({ id, name }) => ({ id, name }))).toEqual(expect.arrayContaining([
      { id: "bni-multi-person-recognition-grid", name: "Recognition grid — category" },
      { id: "bni-multi-person-recognition-company-grid", name: "Recognition grid — company" },
    ]));
  });

  it("keeps named daily-use masters valid without attaching private assets", () => {
    const required = [
      { name: "Weekly presenter", templateKey: "weekly_presentation", fields: ["photo", "name", "business_type", "company", "next_presenter", "timer"] },
      { name: "Referral & testimonial scorecard", templateKey: "referrals_testimonials", fields: ["photo", "name", "business_type", "company", "next_presenter", "timer", "referrals", "one_to_ones", "ceus"] },
      { name: "Fastest Finger First" },
      { name: "Embedded presentation", templateKey: "external_pptx" },
    ];

    for (const expected of required) {
      const choice = MANAGED_LAYOUT_CATALOG.find(entry => entry.name === expected.name && (!expected.templateKey || entry.templateKey === expected.templateKey));
      expect(choice, expected.name).toBeDefined();
      const document = createManagedLayoutDocument(choice!.id);
      expect(masterLayoutDocumentSchema.safeParse(document).success, expected.name).toBe(true);
      expect(isLayoutCompatible(document, choice!.templateKey), expected.name).toBe(true);
      expect(collectDocumentAssetIds(document), expected.name).toEqual([]);
      if (expected.fields) {
        expect(document.slots.map(slot => slot.name)).toEqual(expect.arrayContaining(expected.fields));
      }
    }

    const embedded = createManagedLayoutDocument("bni-external-pptx-standard");
    expect(embedded).toMatchObject({ templateKey: "external_pptx", slots: [], meta: { sourceStaticMode: "overlay" } });
  });

  it("adds opt-in presenter product-media masters without changing the established daily masters", () => {
    const productMediaChoices = [
      {
        id: "bni-weekly-presentation-presenter-product-media",
        name: "Weekly presenter + product media",
        templateKey: "weekly_presentation",
        expectedSlots: {
          photo: { x: 0.75, y: 1.65, w: 2.65, h: 3.1 },
          name: { x: 3.65, y: 1.65, w: 2.65, h: 0.9 },
          business_type: { x: 3.65, y: 2.78, w: 2.65, h: 0.75 },
          company: { x: 3.65, y: 3.75, w: 2.65, h: 1 },
          member_intro_media: { x: 6.75, y: 1.65, w: 5.833333333333333, h: 3.28125 },
          next_presenter: { x: 0.75, y: 5, w: 11.833333333333334, h: 0.75 },
          timer: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
        },
      },
      {
        id: "bni-referrals-testimonials-presenter-product-media",
        name: "Referral & testimonial + product media",
        templateKey: "referrals_testimonials",
        expectedSlots: {
          photo: { x: 0.75, y: 1.65, w: 2.65, h: 3.1 },
          name: { x: 3.65, y: 1.65, w: 2.65, h: 0.9 },
          business_type: { x: 3.65, y: 2.78, w: 2.65, h: 0.75 },
          company: { x: 3.65, y: 3.75, w: 2.65, h: 1 },
          member_intro_media: { x: 6.75, y: 1.65, w: 5.833333333333333, h: 3.28125 },
          referrals: { x: 0.75, y: 5, w: 1.68, h: 1.1 },
          one_to_ones: { x: 2.62, y: 5, w: 1.68, h: 1.1 },
          ceus: { x: 4.49, y: 5, w: 1.68, h: 1.1 },
          next_presenter: { x: 6.75, y: 5, w: 5.833333333333333, h: 0.75 },
          timer: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
        },
      },
    ] as const;

    expect(managedLayoutsForTemplate("weekly_presentation").map(choice => choice.id)).toEqual([
      "bni-weekly-presentation-standard",
      "bni-weekly-presentation-presenter-product-media",
    ]);
    expect(managedLayoutsForTemplate("referrals_testimonials").map(choice => choice.id)).toEqual([
      "bni-referrals-testimonials-standard",
      "bni-referrals-testimonials-fastest-finger-first",
      "bni-referrals-testimonials-presenter-product-media",
    ]);

    for (const choice of productMediaChoices) {
      expect(MANAGED_LAYOUT_CATALOG).toContainEqual(expect.objectContaining({
        id: choice.id,
        name: choice.name,
        templateKey: choice.templateKey,
        variant: "presenter-product-media",
      }));
      const document = createManagedLayoutDocument(choice.id);
      const slots = new Map(document.slots.map(slot => [slot.name, slot]));
      expect([...slots.keys()].sort()).toEqual(["title", ...Object.keys(choice.expectedSlots)].sort());
      for (const [name, bbox] of Object.entries(choice.expectedSlots)) {
        expect(slots.get(name)?.bbox, `${choice.id}:${name}`).toEqual(bbox);
      }
      expect(slots.get("member_intro_media")).toMatchObject({ kind: "photo_grid", mediaFit: "contain" });
      expect(slots.has("video_path")).toBe(false);
      expect(slots.get("member_intro_media")!.bbox.w / slots.get("member_intro_media")!.bbox.h).toBeCloseTo(16 / 9, 12);
      expect(document.meta?.managedLayout?.chromeMode).toBe("reserved");
      expect([...collectDocumentAssetIds(document)]).toEqual([]);

      const boxes = document.slots.map(slot => ({ name: slot.name!, bbox: slot.bbox }));
      for (const [index, current] of boxes.entries()) {
        for (const other of boxes.slice(index + 1)) {
          const overlaps = current.bbox.x < other.bbox.x + other.bbox.w
            && current.bbox.x + current.bbox.w > other.bbox.x
            && current.bbox.y < other.bbox.y + other.bbox.h
            && current.bbox.y + current.bbox.h > other.bbox.y;
          expect(overlaps, `${choice.id}: ${current.name} overlaps ${other.name}`).toBe(false);
        }
      }

      const fitted = resolveManagedLayoutGeometry(document, {
        headerEnabled: true,
        headerHeightIn: 1,
        footerEnabled: true,
        footerHeightIn: 0.8,
      });
      for (const slot of fitted.document.slots) {
        expect(slot.bbox.x).toBeGreaterThanOrEqual(fitted.contentBounds.x);
        expect(slot.bbox.y).toBeGreaterThanOrEqual(fitted.contentBounds.y);
        expect(slot.bbox.x + slot.bbox.w).toBeLessThanOrEqual(fitted.contentBounds.x + fitted.contentBounds.w);
        expect(slot.bbox.y + slot.bbox.h).toBeLessThanOrEqual(fitted.contentBounds.y + fitted.contentBounds.h);
      }
      const fittedBoxes = fitted.document.slots.map(slot => ({ name: slot.name!, bbox: slot.bbox }));
      for (const [index, current] of fittedBoxes.entries()) {
        for (const other of fittedBoxes.slice(index + 1)) {
          const overlaps = current.bbox.x < other.bbox.x + other.bbox.w
            && current.bbox.x + current.bbox.w > other.bbox.x
            && current.bbox.y < other.bbox.y + other.bbox.h
            && current.bbox.y + current.bbox.h > other.bbox.y;
          expect(overlaps, `${choice.id}: fitted ${current.name} overlaps ${other.name}`).toBe(false);
        }
      }
    }

    expect(createManagedLayoutDocument("bni-weekly-presentation-standard").slots.map(slot => slot.name)).toEqual([
      "title", "photo", "name", "company", "business_type", "next_presenter", "timer",
    ]);
    expect(createManagedLayoutDocument("bni-referrals-testimonials-standard").slots.map(slot => slot.name)).toEqual([
      "title", "photo", "name", "company", "business_type", "next_presenter", "timer", "referrals", "one_to_ones", "ceus",
    ]);
  });

  it("serializes the reference-deck one-member field positions for weekly, scorecard and Fastest Finger First masters", () => {
    const slotsByName = (id: string) => new Map(createManagedLayoutDocument(id).slots.map(slot => [slot.name, slot]));

    const weekly = slotsByName("bni-weekly-presentation-standard");
    expect(weekly.get("photo")?.bbox).toEqual({ x: 0.55, y: 1.5, w: 3.8, h: 4.5 });
    expect(weekly.get("name")?.bbox).toEqual({ x: 4.7, y: 1.55, w: 8.3, h: 0.95 });
    expect(weekly.get("business_type")?.bbox).toEqual({ x: 4.7, y: 2.6, w: 8.3, h: 1.1 });
    expect(weekly.get("company")?.bbox).toEqual({ x: 4.7, y: 3.75, w: 8.3, h: 1.3 });
    expect(weekly.get("next_presenter")?.bbox).toEqual({ x: 4.7, y: 5.1, w: 8.3, h: 0.85 });
    expect(weekly.get("timer")?.bbox).toEqual({ x: 10.2, y: 6.2, w: 1.3, h: 1.3 });

    const scorecard = slotsByName("bni-referrals-testimonials-standard");
    expect(scorecard.get("name")?.bbox).toEqual({ x: 5, y: 1.55, w: 4, h: 0.95 });
    expect(scorecard.get("next_presenter")?.bbox).toEqual({ x: 5, y: 4.7, w: 4, h: 0.7 });
    expect(scorecard.get("referrals")?.bbox).toEqual({ x: 9.3, y: 1.5, w: 3, h: 1.15 });
    expect(scorecard.get("one_to_ones")?.bbox).toEqual({ x: 9.3, y: 2.8, w: 3, h: 1.15 });
    expect(scorecard.get("ceus")?.bbox).toEqual({ x: 9.3, y: 4.1, w: 3, h: 1.15 });

    const fastestFingerFirst = slotsByName("bni-referrals-testimonials-fastest-finger-first");
    expect([...fastestFingerFirst.keys()]).toEqual(["title", "photo", "name", "next_presenter"]);
    expect(fastestFingerFirst.get("next_presenter")?.bbox).toEqual({ x: 5, y: 4.7, w: 4, h: 0.7 });
  });

  it("rejects an unknown choice without falling back to a misleading static layout", () => {
    expect(() => createManagedLayoutDocument("unregistered-choice")).toThrow(/unknown/i);
  });
});
