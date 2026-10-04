import { describe, expect, it } from "vitest";
import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  type MasterLayoutDocument,
} from "@/lib/ppt/master-layout";
import {
  clampCanvasElementToContentBounds,
  createManagedLayoutCanvasState,
  type ManagedLayoutCanvasTheme,
} from "../managed-layout-canvas-state";

const theme: ManagedLayoutCanvasTheme = {
  headerText: "Chapter header",
  headerHeightIn: 1,
  footerText: "Chapter footer",
  footerHeightIn: 0.5,
};

function document(overrides: Partial<MasterLayoutDocument> = {}): MasterLayoutDocument {
  return {
    version: 1,
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "theme" },
    elements: [{
      id: "title",
      type: "text",
      bbox: { x: 1, y: 1, w: 10, h: 1 },
      text: "Original title",
      font: { family: "Calibri", size: 32, weight: 700, color: "#000000" },
      align: "left",
      verticalAlign: "middle",
    }],
    slots: [{
      id: "video",
      name: "video_path",
      kind: "photo_grid",
      bbox: { x: 2, y: 2, w: 8, h: 3 },
      nativeGeometrySeed: { x: 2, y: 2, w: 8, h: 3 },
      photoShape: "rect",
      mediaType: "video",
    }],
    meta: {
      managedLayout: {
        catalogId: "bni-video",
        category: "video",
        variant: "branded-large",
        chromeMode: "reserved",
        contentBounds: { x: 1, y: 1, w: 10, h: 5 },
      },
    },
    ...overrides,
  };
}

describe("createManagedLayoutCanvasState", () => {
  it("retains legacy additions by reference and clamps managed additions to the editable content region", () => {
    const addition = {
      id: "new-text",
      type: "text" as const,
      bbox: { x: -0.4, y: 0.5, w: 12, h: 2 },
      text: "New text",
      font: { family: "Calibri", size: 24, weight: 400 as const, color: "#000000" },
      align: "left" as const,
      verticalAlign: "top" as const,
    };
    const bounds = { x: 1, y: 1, w: 10, h: 5 };

    expect(clampCanvasElementToContentBounds(addition, bounds, false)).toBe(addition);
    expect(clampCanvasElementToContentBounds(addition, bounds, true)).toMatchObject({
      bbox: { x: 1, y: 1, w: 10, h: 2 },
    });
  });

  it("fits display geometry around header/footer then maps a drag and text edit back to the stored base", () => {
    const base = document();
    const state = createManagedLayoutCanvasState(base, theme);
    const displayTitle = state.displayDocument.elements[0];
    const displaySlot = state.displayDocument.slots[0];

    expect(state.error).toBeNull();
    expect(state.enforceContentBounds).toBe(true);
    expect(state.contentBounds).toEqual({ x: 0, y: 1, w: SLIDE_W_INCHES, h: 6 });
    expect(displayTitle.type === "text" ? displayTitle.bbox : null).toEqual({ x: 0, y: 1, w: SLIDE_W_INCHES, h: 1.2 });
    expect(displaySlot.bbox).toEqual({ x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 });

    const basePartial = state.toBaseElementPartial({
      bbox: { x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 },
      text: "Edited title",
    });
    const saved = {
      ...base,
      elements: base.elements.map((element) => element.id === "title" ? { ...element, ...basePartial } : element),
    } as MasterLayoutDocument;
    const reloaded = createManagedLayoutCanvasState(saved, theme);

    expect(basePartial).toMatchObject({
      bbox: { x: 2, y: 2, w: 8, h: 3 },
      text: "Edited title",
    });
    expect(reloaded.displayDocument.elements[0]).toMatchObject({
      text: "Edited title",
      bbox: { x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 },
    });
  });

  it("maps slot native geometry and a display-coordinate addition back to base coordinates", () => {
    const state = createManagedLayoutCanvasState(document(), theme);
    const baseSlot = state.toBaseSlot({
      ...state.displayDocument.slots[0],
      bbox: { x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 },
      nativeGeometrySeed: { x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 },
    });
    const baseAddition = state.toBaseElement({
      id: "new-text",
      type: "text",
      bbox: { x: 0, y: 1, w: SLIDE_W_INCHES, h: 1.2 },
      text: "New text",
      font: { family: "Calibri", size: 24, weight: 400, color: "#000000" },
      align: "left",
      verticalAlign: "top",
    });

    expect(baseSlot.bbox).toEqual({ x: 2, y: 2, w: 8, h: 3 });
    expect(baseSlot.nativeGeometrySeed).toEqual({ x: 2, y: 2, w: 8, h: 3 });
    expect(baseAddition.type === "text" ? baseAddition.bbox : null).toEqual({ x: 1, y: 1, w: 10, h: 1 });
    expect(baseAddition.type === "text" ? baseAddition.font : null).toEqual({
      family: "Calibri",
      size: 24,
      weight: 400,
      color: "#000000",
    });
  });

  it("keeps legacy documents and patches by reference", () => {
    const legacy = document({ meta: undefined });
    const patch = { text: "Legacy edit" };
    const state = createManagedLayoutCanvasState(legacy, theme);

    expect(state.displayDocument).toBe(legacy);
    expect(state.toBaseElementPartial(patch)).toBe(patch);
    expect(state.suppressChapterChrome).toBe(false);
    expect(state.enforceContentBounds).toBe(false);
  });

  it("suppresses chapter chrome for a full-slide managed document", () => {
    const fullSlide = document({
      meta: {
        managedLayout: {
          catalogId: "bni-video",
          category: "video",
          variant: "full-slide",
          chromeMode: "none",
          contentBounds: { x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES },
        },
      },
    });

    const state = createManagedLayoutCanvasState(fullSlide, theme);

    expect(state.displayDocument).toBe(fullSlide);
    expect(state.suppressChapterChrome).toBe(true);
    expect(state.enforceContentBounds).toBe(true);
  });

  it("returns the stored document and an actionable error for invalid branding geometry", () => {
    const invalidTheme: ManagedLayoutCanvasTheme = {
      headerEnabled: true,
      headerHeightIn: 4,
      footerEnabled: true,
      footerHeightIn: 4,
    };
    const base = document();

    const state = createManagedLayoutCanvasState(base, invalidTheme);

    expect(state.displayDocument).toBe(base);
    expect(state.error).toMatch(/no positive content area/i);
    expect(state.enforceContentBounds).toBe(true);
    expect(state.toBaseSlotPartial({ bbox: { x: 2, y: 2, w: 8, h: 3 } })).toEqual({ bbox: { x: 2, y: 2, w: 8, h: 3 } });
  });
});
