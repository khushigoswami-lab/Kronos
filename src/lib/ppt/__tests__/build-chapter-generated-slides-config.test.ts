import { describe, expect, it } from "vitest";
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";

describe("applyGeneratedSlideDefinitionConfig", () => {
  it("keeps authoritative designation members while applying safe saved config to every generated page", () => {
    const slides = {
      slide_03_success_story: { members: [{ name: "Chapter A member" }], title: "Generated" },
      slide_03_success_story__2: { members: [{ name: "Chapter A overflow" }], title: "Generated" },
    };

    applyGeneratedSlideDefinitionConfig(slides, [{
      slideKey: "slide_03_success_story",
      config: {
        members: [{ name: "Stale saved member" }],
        title: "Saved title",
        sponsor_videos: { "member-a": "/uploads/a.mp4" },
        accent: "#123456",
      },
    }]);

    expect(slides).toEqual({
      slide_03_success_story: {
        members: [{ name: "Chapter A member" }],
        title: "Saved title",
        accent: "#123456",
      },
      slide_03_success_story__2: {
        members: [{ name: "Chapter A overflow" }],
        title: "Saved title",
        accent: "#123456",
      },
    });
  });

  it("retains saved designation content when the generator has no mapping", () => {
    const slides: Record<string, Record<string, unknown>> = {};
    applyGeneratedSlideDefinitionConfig(slides, [{
      slideKey: "slide_03_success_story",
      config: { members: [{ name: "Configured person" }], title: "Configured title" },
    }]);

    expect(slides.slide_03_success_story).toEqual({
      members: [{ name: "Configured person" }],
      title: "Configured title",
    });
  });
});