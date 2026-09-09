import { describe, expect, it } from "vitest";
import { resolvePresentationSlideBackground } from "../presentation-slide-background";
import type { LayoutBackground } from "../master-layout";
import type { PresentationBackground } from "../presentation";

const theme = {
  bgEnabled: true,
  bgAssetId: "chapter-bg",
  bgFit: "contain",
};

describe.skip("resolvePresentationSlideBackground", () => {
  it("keeps a presentation color background ahead of the chapter theme image", () => {
    const slideBackground: PresentationBackground = { type: "color", value: "#123456" };
    const masterBackground: LayoutBackground = { type: "theme" };

    expect(resolvePresentationSlideBackground(slideBackground, masterBackground, theme)).toEqual({
      type: "color",
      value: "#123456",
    });
  });

  it("resolves a theme master background to the chapter background asset", () => {
    const masterBackground: LayoutBackground = { type: "theme" };

    expect(resolvePresentationSlideBackground(undefined, masterBackground, theme)).toEqual({
      type: "image",
      assetId: "chapter-bg",
      fit: "contain",
    });
  });

  it("turns the legacy Kronos seed background into a white color background", () => {
    const masterBackground: LayoutBackground = {
      type: "image",
      assetId: "_seed/kronos-bg",
      fit: "cover",
    };

    expect(resolvePresentationSlideBackground(undefined, masterBackground, theme)).toEqual({
      type: "color",
      value: "#FFFFFF",
    });
  });
});
