import { describe, expect, it } from "vitest";
import { masterLayoutDocumentSchema } from "../master-layout";

const nativeAnthem = {
  version: 1,
  templateKey: "video",
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "image", assetId: "owned-static-background", fit: "fill" },
  elements: [],
  slots: [
    {
      id: "title", kind: "title", name: "title",
      bbox: { x: 0.5, y: 0.15, w: 12.33299978127734, h: 0.9 },
      defaultFont: { family: "Calibri", size: 39.5, weight: 700, color: "#C8102E" },
      align: "center", verticalAlign: "top",
      textFrame: { marginLeft: 0.1, marginTop: 0.05, marginRight: 0.1, marginBottom: 0.05, unit: "in", wordWrap: true },
    },
    {
      id: "video_path", kind: "photo_grid", name: "video_path",
      bbox: { x: 2, y: 1.35, w: 9.33299978127734, h: 5 },
      photoShape: "rect", photoCount: 1, mediaFit: "stretch", mediaType: "video",
      autoPlay: true, emptyState: { type: "solid", color: "#000000" },
    },
  ],
};

describe("native PowerPoint layout round trip", () => {
  it("retains half-point fonts, original text padding and dynamic video behavior on save", () => {
    expect(masterLayoutDocumentSchema.parse(nativeAnthem)).toEqual(nativeAnthem);
  });

  it("rejects negative padding and unsupported media behavior", () => {
    const invalid = structuredClone(nativeAnthem);
    invalid.slots[0].textFrame!.marginLeft = -1;
    expect(masterLayoutDocumentSchema.safeParse(invalid).success).toBe(false);
    expect(masterLayoutDocumentSchema.safeParse({ ...nativeAnthem, slots: [{ ...nativeAnthem.slots[1], mediaFit: "invalid" }] }).success).toBe(false);
  });

  it("keeps older documents valid without adding or changing native defaults", () => {
    const old = { ...nativeAnthem, slots: [{ id: "title", kind: "title", name: "title", bbox: nativeAnthem.slots[0].bbox, defaultFont: { family: "Calibri", size: 40, weight: 700, color: "#C8102E" }, align: "center" }] };
    expect(masterLayoutDocumentSchema.parse(old)).toEqual(old);
  });
});
