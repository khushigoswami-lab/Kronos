import { describe, it, expect } from "vitest";
import { resolveSlideBackground } from "../resolve-slide-background";
import type { LayoutBackground } from "../master-layout";

const theme = {
  bgEnabled: true,
  bgAssetId: "chapter-bg",
  bgFit: "contain" as const,
};

describe.skip("resolveSlideBackground", () => {
  it("keeps a solid-color slide as color only, even when the chapter has a background image", () => {
    const slide: LayoutBackground = { type: "color", value: "#123456" };
    expect(resolveSlideBackground(slide, theme)).toEqual({
      type: "color",
      value: "#123456",
    });
  });

  it("keeps a per-slide image and does not substitute the seed Kronos background", () => {
    const slide: LayoutBackground = {
      type: "image",
      assetId: "uploaded-bg",
      fit: "cover",
    };
    const resolved = resolveSlideBackground(slide, theme);
    expect(resolved).toEqual(slide);
    if (resolved.type === "image") {
      expect(resolved.assetId).not.toBe("_seed/kronos-bg");
    }
  });

  it("falls back to white when the slide is an image with no asset uploaded yet", () => {
    expect(
      resolveSlideBackground({ type: "image", fit: "cover" }, theme),
    ).toEqual({ type: "color", value: "#FFFFFF" });
  });

  it("does not paint the hardcoded Kronos seed JPEG as a slide background", () => {
    expect(
      resolveSlideBackground(
        { type: "image", assetId: "_seed/kronos-bg", fit: "cover" },
        theme,
      ),
    ).toEqual({ type: "color", value: "#FFFFFF" });
  });

  it("uses the chapter theme image only when the slide opts into theme", () => {
    const slide: LayoutBackground = { type: "theme" };
    expect(resolveSlideBackground(slide, theme)).toEqual({
      type: "image",
      assetId: "chapter-bg",
      fit: "contain",
    });
  });

  it("falls back to white when the slide opts into theme but no chapter image is enabled", () => {
    expect(
      resolveSlideBackground({ type: "theme" }, { bgEnabled: false, bgAssetId: "chapter-bg", bgFit: "cover" }),
    ).toEqual({ type: "color", value: "#FFFFFF" });
    expect(resolveSlideBackground({ type: "theme" }, null)).toEqual({
      type: "color",
      value: "#FFFFFF",
    });
  });
});
