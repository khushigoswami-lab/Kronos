import { describe, test, expect } from "vitest";
import { collectDocumentAssetIds } from "../collect-document-asset-ids";
import { defaultLayoutDocument } from "../layout-defaults";
import type { MasterLayoutDocument } from "../master-layout";

describe("collectDocumentAssetIds", () => {
  test("returns empty for a null document", () => {
    expect(collectDocumentAssetIds(null)).toEqual([]);
  });

  test("collects the background image's assetId", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "image", assetId: "bg-1", fit: "cover" },
    };
    expect(collectDocumentAssetIds(doc)).toEqual(["bg-1"]);
  });

  test("skips an image background with no assetId yet", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "image", fit: "cover" },
    };
    expect(collectDocumentAssetIds(doc)).toEqual([]);
  });

  test("skips a theme background until it is resolved from the chapter theme", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "theme" },
    };
    expect(collectDocumentAssetIds(doc)).toEqual([]);
  });

  test("does not collect the seed Kronos background as a custom slide image", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "image", assetId: "_seed/kronos-bg", fit: "cover" },
    };
    expect(collectDocumentAssetIds(doc)).toEqual([]);
  });

  test("collects the chapter theme image only when the slide opts into theme", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "theme" },
    };
    expect(
      collectDocumentAssetIds(doc, {
        bgEnabled: true,
        bgAssetId: "chapter-bg",
        bgFit: "contain",
      }),
    ).toEqual(["chapter-bg"]);
  });

  test("does not treat renderer-owned seed elements as chapter layout assets", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      elements: [
        { id: "seed-logo", type: "image", bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId: "_seed/bni-logo" },
        { id: "chapter-logo", type: "image", bbox: { x: 1, y: 1, w: 1, h: 1 }, assetId: "chapter-logo" },
      ],
    };
    expect(collectDocumentAssetIds(doc)).toEqual(["chapter-logo"]);
  });
  test("collects assetIds from every image element, ignoring non-image elements", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      elements: [
        { id: "1", type: "image", bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId: "img-1" },
        { id: "2", type: "image", bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId: "img-2" },
        {
          id: "3",
          type: "text",
          bbox: { x: 0, y: 0, w: 1, h: 1 },
          text: "hi",
          font: { family: "Arial", size: 12, weight: 400, color: "#000000" },
          align: "left",
          verticalAlign: "top",
        },
      ],
    };
    expect(collectDocumentAssetIds(doc)).toEqual(["img-1", "img-2"]);
  });

  test("de-duplicates repeated assetIds", () => {
    const doc: MasterLayoutDocument = {
      ...defaultLayoutDocument(),
      background: { type: "image", assetId: "shared", fit: "cover" },
      elements: [
        { id: "1", type: "image", bbox: { x: 0, y: 0, w: 1, h: 1 }, assetId: "shared" },
      ],
    };
    expect(collectDocumentAssetIds(doc)).toEqual(["shared"]);
  });
});
