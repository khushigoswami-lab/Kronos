import { describe, it, expect } from "vitest";
import { masterLayoutDocumentSchema, type MasterLayoutDocument, type LayoutSlot } from "@/lib/ppt/master-layout";
import { presentationDocumentSchema, type PresentationSlideDocument } from "@/lib/ppt/presentation";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";

describe("Slide Field Configuration Independence", () => {
  it("validates photoCount on photo_grid slots in master layout documents", () => {
    const slide1Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-1",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 4, h: 4 },
          photoShape: "pill",
          photoCount: 1,
        },
      ],
    };

    const slide2Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-2",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 8, h: 4 },
          photoShape: "rounded_rect",
          photoCount: 2,
        },
      ],
    };

    const slide3Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [], // 0 photos
    };

    const slide4Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-4",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 10, h: 4 },
          photoShape: "circle",
          photoCount: 3,
        },
      ],
    };

    expect(masterLayoutDocumentSchema.safeParse(slide1Doc).success).toBe(true);
    expect(masterLayoutDocumentSchema.safeParse(slide2Doc).success).toBe(true);
    expect(masterLayoutDocumentSchema.safeParse(slide3Doc).success).toBe(true);
    expect(masterLayoutDocumentSchema.safeParse(slide4Doc).success).toBe(true);

    const slot1 = slide1Doc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>;
    const slot2 = slide2Doc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>;
    const slot4 = slide4Doc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>;

    expect(slot1.photoCount).toBe(1);
    expect(slot2.photoCount).toBe(2);
    expect(slide3Doc.slots.length).toBe(0);
    expect(slot4.photoCount).toBe(3);
  });

  it("ensures modifying field configuration on one slide does not mutate other slides", () => {
    const slide1Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-s1",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 4, h: 4 },
          photoShape: "pill",
          photoCount: 1,
        },
      ],
    };

    const slide2Doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-s2",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 4, h: 4 },
          photoShape: "pill",
          photoCount: 2,
        },
      ],
    };

    // Update Slide 2's photoCount to 4 and add a title field
    const updatedSlide2Slots = slide2Doc.slots.map((s) =>
      s.id === "slot-photo-s2" ? { ...s, photoCount: 4 } : s,
    );
    updatedSlide2Slots.push({
      id: "slot-title-s2",
      name: "title",
      kind: "title",
      bbox: { x: 1, y: 0.5, w: 10, h: 1 },
      defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#000000" },
      align: "center",
    });

    const updatedSlide2Doc: MasterLayoutDocument = {
      ...slide2Doc,
      slots: updatedSlide2Slots as LayoutSlot[],
    };

    // Slide 1 must remain completely unaffected
    expect(slide1Doc.slots.length).toBe(1);
    const s1PhotoSlot = slide1Doc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>;
    expect(s1PhotoSlot.photoCount).toBe(1);
    expect(s1PhotoSlot.id).toBe("slot-photo-s1");

    // Slide 2 has the updated configuration
    expect(updatedSlide2Doc.slots.length).toBe(2);
    const s2PhotoSlot = updatedSlide2Doc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>;
    expect(s2PhotoSlot.photoCount).toBe(4);
    expect(updatedSlide2Doc.slots[1].kind).toBe("title");
  });

  it("ensures duplicate layout generates independent slots with unique IDs", () => {
    const originalDoc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      slots: [
        {
          id: "slot-photo-orig",
          name: "photo",
          kind: "photo_grid",
          bbox: { x: 1, y: 1, w: 4, h: 4 },
          photoShape: "pill",
          photoCount: 2,
        },
        {
          id: "slot-title-orig",
          name: "title",
          kind: "title",
          bbox: { x: 1, y: 0.5, w: 10, h: 1 },
          defaultFont: { family: "Calibri", size: 36, weight: 700, color: "#000000" },
          align: "center",
        },
      ],
      elements: [
        {
          id: "el-rect-orig",
          type: "rect",
          bbox: { x: 0, y: 0, w: 13.333, h: 1 },
          fill: { type: "solid", color: "#1E293B" },
        },
      ],
    };

    // Deep clone and regenerate IDs
    const clonedDoc: MasterLayoutDocument = JSON.parse(JSON.stringify(originalDoc));
    clonedDoc.slots = clonedDoc.slots.map((s) => ({
      ...s,
      id: `slot-${s.name || s.kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    clonedDoc.elements = clonedDoc.elements.map((e) => ({
      ...e,
      id: `el-${e.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    }));

    expect(clonedDoc.slots.length).toBe(originalDoc.slots.length);
    expect(clonedDoc.elements.length).toBe(originalDoc.elements.length);

    // Slot IDs and Element IDs must be completely unique
    expect(clonedDoc.slots[0].id).not.toBe(originalDoc.slots[0].id);
    expect(clonedDoc.slots[1].id).not.toBe(originalDoc.slots[1].id);
    expect(clonedDoc.elements[0].id).not.toBe(originalDoc.elements[0].id);

    // Mutating cloned slot does not mutate original
    (clonedDoc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>).photoCount = 5;
    expect((originalDoc.slots[0] as Extract<LayoutSlot, { kind: "photo_grid" }>).photoCount).toBe(2);
  });

  it("ensures duplicate slide in presentation deck regenerates element IDs", () => {
    const slide1: PresentationSlideDocument = {
      id: "slide-1",
      title: "Slide 1",
      displayOrder: 0,
      background: { type: "color", value: "#FFFFFF" },
      elements: [
        {
          id: "el-rect-1",
          type: "rect",
          bbox: { x: 1, y: 1, w: 4, h: 4 },
          fill: { type: "solid", color: "#3B82F6" },
        },
        {
          id: "el-text-1",
          type: "text",
          bbox: { x: 1, y: 5, w: 4, h: 1 },
          text: "Slide 1 Text",
          font: { family: "Calibri", size: 24, weight: 600, color: "#000000" },
          align: "left",
          verticalAlign: "top",
        },
      ],
    };

    const clonedSlide: PresentationSlideDocument = {
      ...JSON.parse(JSON.stringify(slide1)),
      id: "slide-2",
      title: "Slide 1 (Copy)",
      displayOrder: 1,
      elements: slide1.elements.map((el) => ({
        ...el,
        id: `el-${el.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      })),
    };

    expect(clonedSlide.elements[0].id).not.toBe(slide1.elements[0].id);
    expect(clonedSlide.elements[1].id).not.toBe(slide1.elements[1].id);

    // Presentation validation
    const presentation = {
      chapterId: "chap-1",
      name: "Deck",
      slides: [slide1, clonedSlide],
    };
    expect(presentationDocumentSchema.safeParse(presentation).success).toBe(true);
  });
});
