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

describe("resolveManagedLayoutGeometry", () => {
  it("keeps legacy documents by reference and does not suppress chapter chrome", () => {
    const doc = document();

    const resolved = resolveManagedLayoutGeometry(doc, {});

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
