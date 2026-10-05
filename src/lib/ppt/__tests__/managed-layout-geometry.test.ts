import { describe, expect, it } from "vitest";
import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  masterLayoutDocumentSchema,
  type MasterLayoutDocument,
} from "../master-layout";
import {
  resolveManagedLayoutGeometry,
  type ManagedLayoutThemeGeometry,
} from "../managed-layout-geometry";
import { createManagedLayoutDocument } from "../managed-layout-catalog";
import { MEMBER_CARD_SAFE_CONTENT_BOUNDS } from "../member-card-layouts";

const managed = (overrides: Partial<NonNullable<MasterLayoutDocument["meta"]>["managedLayout"]> = {}) => ({
  catalogId: "bni-video",
  category: "video" as const,
  variant: "branded-large",
  chromeMode: "reserved" as const,
  contentBounds: { x: 1, y: 1, w: 10, h: 5 },
  ...overrides,
});

function document(overrides: Partial<MasterLayoutDocument> = {}): MasterLayoutDocument {
  return {
    version: 1,
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "theme" },
    elements: [
      {
        id: "title-frame",
        type: "text",
        bbox: { x: 1, y: 1, w: 10, h: 1 },
        text: "Title",
        font: { family: "Calibri", size: 32, weight: 700, color: "#000000" },
        align: "left",
        verticalAlign: "middle",
      },
    ],
    slots: [
      {
        id: "video-frame",
        name: "video_path",
        kind: "photo_grid",
        bbox: { x: 2, y: 2, w: 8, h: 3 },
        photoShape: "rect",
        mediaType: "video",
      },
    ],
    ...overrides,
  };
}

const recognitionGrid = () => createManagedLayoutDocument("bni-multi-person-recognition-grid");

function memberCards(document: MasterLayoutDocument) {
  const slot = document.slots.find((candidate): candidate is Extract<MasterLayoutDocument["slots"][number], { kind: "member_card_grid" }> => candidate.kind === "member_card_grid");
  if (!slot) throw new Error("recognition fixture requires member_card_grid");
  return slot;
}

describe("resolveManagedLayoutGeometry", () => {
  it("keeps legacy documents by reference and does not suppress chapter chrome", () => {
    const doc = document();

    const resolved = resolveManagedLayoutGeometry(doc, { timerEnabled: true, timerXIn: 6, timerYIn: 3, timerSizeIn: 1 });

    expect(resolved.document).toBe(doc);
    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES });
    expect(resolved.suppressChapterChrome).toBe(false);
  });

  it("gives a managed full-slide video the whole canvas and suppresses all chapter chrome", () => {
    const doc = document({
      meta: { managedLayout: managed({ variant: "full-slide", chromeMode: "none", contentBounds: { x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES } }) },
    });

    const resolved = resolveManagedLayoutGeometry(doc, {
      headerEnabled: true,
      headerHeightIn: 0.75,
      footerEnabled: true,
      footerHeightIn: 0.5,
      timerEnabled: true,
      timerXIn: 6,
      timerYIn: 3,
      timerSizeIn: 1,
    });

    expect(resolved.document).toBe(doc);
    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES });
    expect(resolved.suppressChapterChrome).toBe(true);
  });

  it("affinely fits ordinary title and media content below header and above footer text", () => {
    const doc = document({ meta: { managedLayout: managed() } });
    const theme: ManagedLayoutThemeGeometry = {
      headerEnabled: false,
      headerHeightIn: 1,
      headerText: "Chapter header",
      footerEnabled: false,
      footerHeightIn: 0.5,
      footerText: "Chapter footer",
    };

    const resolved = resolveManagedLayoutGeometry(doc, theme);
    const title = resolved.document.elements[0];
    const media = resolved.document.slots[0];

    expect(resolved.contentBounds).toEqual({ x: 0, y: 1, w: SLIDE_W_INCHES, h: 6 });
    expect(title.type === "text" ? title.bbox : null).toEqual({ x: 0, y: 1, w: SLIDE_W_INCHES, h: 1.2 });
    expect(media.bbox).toEqual({ x: 1.3333, y: 2.2, w: 10.6664, h: 3.6 });
    expect(title.type === "text" ? title.font.size : null).toBe(32);
  });

  it("keeps a recognition card grid at its audited bounds when default ChapterTheme bands leave it clear", () => {
    const resolved = resolveManagedLayoutGeometry(recognitionGrid(), {
      headerEnabled: true,
      headerHeightIn: null,
      footerEnabled: true,
      footerHeightIn: null,
    });

    expect(resolved.contentBounds).toEqual(MEMBER_CARD_SAFE_CONTENT_BOUNDS);
    expect(memberCards(resolved.document).bbox).toEqual(MEMBER_CARD_SAFE_CONTENT_BOUNDS);
  });

  it("does not reserve default header/footer bands that draw nothing", () => {
    const doc = createManagedLayoutDocument("bni-weekly-presentation-standard");

    const resolved = resolveManagedLayoutGeometry(doc, {
      headerEnabled: true,
      headerHeightIn: null,
      headerAssetId: null,
      footerEnabled: true,
      footerHeightIn: null,
      footerAssetId: null,
    });

    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES });
    expect(resolved.document).toBe(doc);
    const timer = resolved.document.slots.find((slot) => slot.name === "timer");
    expect(timer?.bbox).toEqual({ x: 10.2, y: 6.2, w: 1.3, h: 1.3 });
  });

  it("still reserves a band that has an asset, an explicit height, or text", () => {
    const doc = () => createManagedLayoutDocument("bni-weekly-presentation-standard");

    const withAsset = resolveManagedLayoutGeometry(doc(), {
      headerEnabled: true,
      headerHeightIn: null,
      headerAssetId: "asset-header",
      footerEnabled: false,
    });
    expect(withAsset.contentBounds.y).toBeCloseTo(0.6, 6);

    const withFooterAsset = resolveManagedLayoutGeometry(doc(), {
      footerEnabled: true,
      footerHeightIn: null,
      footerAssetId: "asset-footer",
    });
    expect(withFooterAsset.contentBounds.h).toBeCloseTo(SLIDE_H_INCHES - 0.4, 6);

    const withHeight = resolveManagedLayoutGeometry(doc(), {
      headerEnabled: true,
      headerHeightIn: 1,
      headerAssetId: null,
    });
    expect(withHeight.contentBounds.y).toBe(1);

    const withText = resolveManagedLayoutGeometry(doc(), {
      headerEnabled: false,
      headerText: "Chapter header",
      headerHeightIn: null,
    });
    expect(withText.contentBounds.y).toBeCloseTo(0.6, 6);
  });

  it("clips a recognition card grid to a restrictive but usable chapter reservation", () => {
    const resolved = resolveManagedLayoutGeometry(recognitionGrid(), {
      headerEnabled: true,
      headerHeightIn: 1.8,
      footerEnabled: true,
      footerHeightIn: 0.4,
    });
    const expected = { x: 0.66665, y: 1.8, w: 11.9997, h: 4.5 };

    expect(resolved.contentBounds).toEqual(expected);
    expect(memberCards(resolved.document).bbox).toEqual(expected);
  });

  it.each([
    [{ headerEnabled: true, headerHeightIn: 6.3, footerEnabled: true, footerHeightIn: 0.4 }, /no positive content/i],
    [{ headerEnabled: true, headerHeightIn: 5.1, footerEnabled: true, footerHeightIn: 0.4 }, /member-card grid.*fit|does not fit/i],
    [{ headerEnabled: true, headerHeightIn: 4, footerEnabled: true, footerHeightIn: 1.220001 }, /member-card grid.*fit|does not fit/i],
  ])("rejects unusable recognition-card content after chapter reservations", (theme, expected) => {
    expect(() => resolveManagedLayoutGeometry(recognitionGrid(), theme)).toThrow(expected);
  });

  it("reserves a header text box moved directly below its normal header band", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    const resolved = resolveManagedLayoutGeometry(doc, {
      headerText: "Chapter header",
      headerHeightIn: 0.6,
      headerTextXIn: 2.6666,
      headerTextYIn: 0.5,
    });

    expect(resolved.contentBounds).toEqual({ x: 0, y: 1.1, w: SLIDE_W_INCHES, h: 6.4 });
  });

  it("reserves a footer text box moved directly above its normal footer band", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    const resolved = resolveManagedLayoutGeometry(doc, {
      footerText: "Chapter footer",
      footerHeightIn: 0.4,
      footerTextXIn: 2.6666,
      footerTextYIn: 6.7,
    });

    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: 6.7 });
  });

  it("rejects header text moved into the interior of managed content", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    expect(() => resolveManagedLayoutGeometry(doc, {
      headerText: "Chapter header",
      headerHeightIn: 0.6,
      headerTextXIn: 2.6666,
      headerTextYIn: 2,
    })).toThrow(/movable header text overlaps managed content region/i);
  });

  it("rejects an enabled chapter timer placed inside managed content", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    expect(() => resolveManagedLayoutGeometry(doc, {
      timerEnabled: true,
      timerXIn: 6,
      timerYIn: 3,
      timerSizeIn: 1,
    })).toThrow(/chapter timer overlaps managed content region/i);
  });

  it("reserves an enabled chapter timer placed against the content edge", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    const resolved = resolveManagedLayoutGeometry(doc, {
      timerEnabled: true,
      timerXIn: 0,
      timerYIn: 3,
      timerSizeIn: 1,
    });

    expect(resolved.contentBounds).toEqual({ x: 1, y: 0, w: 12.333, h: SLIDE_H_INCHES });
  });

  it("does not reserve a synthetic chapter timer when the managed master owns a typed timer slot", () => {
    const doc = document({
      meta: { managedLayout: managed() },
      slots: [
        {
          id: "timer-slot",
          name: "timer",
          kind: "body",
          bbox: { x: 1, y: 1, w: 4, h: 1 },
        },
      ],
    });

    const resolved = resolveManagedLayoutGeometry(doc, {
      timerEnabled: true,
      timerXIn: 6,
      timerYIn: 3,
      timerSizeIn: 1,
    });

    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES });
  });

  it("recognizes an existing semantic timer element as the managed timer owner", () => {
    const doc = document({
      meta: { managedLayout: managed() },
      elements: [
        {
          id: "countdown-timer",
          type: "rect",
          bbox: { x: 1, y: 1, w: 1, h: 1 },
          fill: { type: "solid", color: "#000000" },
        },
      ],
    });

    const resolved = resolveManagedLayoutGeometry(doc, {
      timerEnabled: true,
      timerXIn: 6,
      timerYIn: 3,
      timerSizeIn: 1,
    });

    expect(resolved.contentBounds).toEqual({ x: 0, y: 0, w: SLIDE_W_INCHES, h: SLIDE_H_INCHES });
  });

  it("rejects a foreground logo placed in the managed content area", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    expect(() => resolveManagedLayoutGeometry(doc, {
      logos: [{ assetId: "logo", xIn: 5, yIn: 2, widthIn: 2 }],
      assetDimensions: { logo: { width: 400, height: 100 } },
    })).toThrow(/foreground logo overlaps managed content region/i);
  });

  it("reserves a side logo before fitting ordinary managed content", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    const resolved = resolveManagedLayoutGeometry(doc, {
      headerText: "Chapter header",
      headerHeightIn: 1,
      logos: [{ assetId: "logo", xIn: 0, yIn: 2, widthIn: 1.5 }],
      assetDimensions: { logo: { width: 400, height: 100 } },
    });
    const title = resolved.document.elements[0];

    expect(resolved.contentBounds).toEqual({ x: 1.5, y: 1, w: 11.833, h: 6.5 });
    expect(title.type === "text" ? title.bbox : null).toEqual({ x: 1.5, y: 1, w: 11.833, h: 1.3 });
  });

  it("rejects a header and footer that leave no positive content height", () => {
    const doc = document({ meta: { managedLayout: managed() } });

    expect(() => resolveManagedLayoutGeometry(doc, {
      headerEnabled: true,
      headerHeightIn: 4,
      footerEnabled: true,
      footerHeightIn: 4,
    })).toThrow(/no positive content area/i);
  });
});

describe("managedLayout schema", () => {
  it("rejects unsupported catalog metadata and non-canvas chrome-free bounds", () => {
    const invalidCategory = document({
      meta: { managedLayout: { ...managed(), category: "unknown" as never } },
    });
    const invalidChromeFreeBounds = document({
      meta: { managedLayout: managed({ chromeMode: "none", contentBounds: { x: 1, y: 1, w: 10, h: 5 } }) },
    });

    expect(masterLayoutDocumentSchema.safeParse(invalidCategory).success).toBe(false);
    expect(masterLayoutDocumentSchema.safeParse(invalidChromeFreeBounds).success).toBe(false);
  });
});
