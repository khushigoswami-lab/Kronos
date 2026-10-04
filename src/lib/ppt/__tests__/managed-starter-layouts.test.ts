import {describe, expect, it} from "vitest";
import {planManagedStarterLayouts} from "../managed-starter-layouts";
import {collectDocumentAssetIds} from "../collect-document-asset-ids";
import {masterLayoutDocumentSchema} from "../master-layout";

describe("chapter starter master plan", () => {
  it("groups slides by real renderer family and gives each a ready private-free base design", () => {
    const planned = planManagedStarterLayouts({slides: [
      {slideKey: "a",templateKey: "video"}, {slideKey: "b",templateKey: "video"},
      {slideKey: "c",templateKey: "welcome"}, {slideKey: "embedded",templateKey: "external_pptx"},
    ],roleMappings: []});
    expect(planned).toHaveLength(3);
    const video = planned.find(row => row.document.templateKey === "video")!;
    expect(video.slideKeys).toEqual(["a","b"]);
    expect(video.catalogId).toBe("bni-video-centred");
    const embedded = planned.find(row => row.document.templateKey === "external_pptx")!;
    expect(embedded.catalogId).toBe("bni-external-pptx-standard");
    expect(embedded.slideKeys).toEqual(["embedded"]);
    expect(embedded.document).toMatchObject({ slots: [], meta: { sourceStaticMode: "overlay" } });
    for (const row of planned) {
      expect(row.name).toMatch(/^BNI — /);
      expect(masterLayoutDocumentSchema.safeParse(row.document).success).toBe(true);
      expect(collectDocumentAssetIds(row.document)).toEqual([]);
    }
  });
  it("uses chapter role mapping before definition and known catalog fallback", () => {
    const planned = planManagedStarterLayouts({slides: [
      {slideKey: "owned-role",templateKey: "single_person"},
      {slideKey: "slide_01_welcome",templateKey: ""},
    ],roleMappings: [{slideId: "owned-role",templateKey: "multi_person"}]});
    expect(planned.find(row => row.document.templateKey === "multi_person")?.slideKeys).toEqual(["owned-role"]);
    expect(planned.find(row => row.document.templateKey === "welcome")?.slideKeys).toEqual(["slide_01_welcome"]);
    expect(planned.some(row => row.document.templateKey === "single_person")).toBe(false);
  });
  it("never invents a family for unknown or explicitly unsupported slides", () => {
    expect(planManagedStarterLayouts({slides: [{slideKey: "unknown",templateKey: ""}, {slideKey:"video-id",templateKey:"not_registered"}],roleMappings:[]})).toEqual([]);
  });
  it("returns independent editable documents for separate chapters", () => {
    const input = {slides:[{slideKey:"welcome",templateKey:"welcome"}],roleMappings:[]};
    const first = planManagedStarterLayouts(input);
    const second = planManagedStarterLayouts(input);
    first[0].document.background = {type:"color",value:"#123456"};
    expect(second[0].document.background).not.toEqual(first[0].document.background);
  });
});
