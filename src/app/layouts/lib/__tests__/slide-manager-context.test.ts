import { describe, expect, it } from "vitest";
import {
  buildSlideManagerLayoutHref,
  initialSlideManagerTargetSelection,
  parseSlideManagerOrigin,
  resolveSlideManagerOrigin,
} from "../slide-manager-context";

const origin = {
  chapterId: "chapter-kronos",
  slideId: "slide-welcome-id",
  slideKey: "welcome",
  layoutId: "layout-welcome",
};

const loadedSlides = [
  { id: "slide-welcome-id", chapterId: "chapter-kronos", slideKey: "welcome" },
  { id: "slide-agenda-id", chapterId: "chapter-kronos", slideKey: "agenda" },
];

describe("slide manager layout origin context", () => {
  it("encodes only the concrete originating slide identity", () => {
    const href = buildSlideManagerLayoutHref(origin);
    const url = new URL(href, "https://bni.example");

    expect(url.pathname).toBe("/layouts");
    expect(Object.fromEntries(url.searchParams.entries())).toEqual(origin);
    expect(url.searchParams.has("returnTo")).toBe(false);
  });

  it("derives the return anchor and preview selection from the loaded authorized slide", () => {
    const parsed = parseSlideManagerOrigin({ ...origin, returnTo: "https://untrusted.example" });
    const resolved = resolveSlideManagerOrigin({
      origin: parsed,
      currentChapterId: "chapter-kronos",
      currentChapterSlug: "kronos",
      slides: loadedSlides,
      layoutIds: ["layout-welcome"],
      activeLayoutId: "layout-welcome",
    });

    expect(resolved).toMatchObject({
      returnHref: "/kronos/slide-manager#slide-welcome",
      isActiveLayout: true,
      slide: loadedSlides[0],
    });
    expect(initialSlideManagerTargetSelection(resolved)).toEqual({
      scope: "CUSTOM",
      selectedSlideKeys: ["welcome"],
    });
  });

  it("fails closed for foreign, stale, or switched-layout context", () => {
    const parsed = parseSlideManagerOrigin(origin);

    expect(
      resolveSlideManagerOrigin({
        origin: parsed,
        currentChapterId: "chapter-other",
        currentChapterSlug: "other",
        slides: loadedSlides,
        layoutIds: ["layout-welcome"],
        activeLayoutId: "layout-welcome",
      }),
    ).toBeNull();
    expect(
      resolveSlideManagerOrigin({
        origin: { ...parsed!, slideKey: "stale-key" },
        currentChapterId: "chapter-kronos",
        currentChapterSlug: "kronos",
        slides: loadedSlides,
        layoutIds: ["layout-welcome"],
        activeLayoutId: "layout-welcome",
      }),
    ).toBeNull();

    const switched = resolveSlideManagerOrigin({
      origin: parsed,
      currentChapterId: "chapter-kronos",
      currentChapterSlug: "kronos",
      slides: loadedSlides,
      layoutIds: ["layout-welcome"],
      activeLayoutId: "layout-agenda",
    });
    expect(switched?.returnHref).toBe("/kronos/slide-manager#slide-welcome");
    expect(switched?.isActiveLayout).toBe(false);
    expect(initialSlideManagerTargetSelection(switched)).toBeNull();
    expect(parseSlideManagerOrigin({ ...origin, slideId: [origin.slideId] })).toBeNull();
  });
});
