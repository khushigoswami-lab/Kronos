import { describe, expect, it, vi } from "vitest";
import { applyGeneratedSlideDefinitionConfig } from "../build-chapter-generated-slides";

// These config-only tests never query chapter data or initialize a database.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

describe("applyGeneratedSlideDefinitionConfig", () => {
  it("retains unrelated champion and rules config, including generator-consumed keys outside designations", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_37_champions: { title: "Assignment Title" },
      slide_18_silver_club: { people: [{ name: "Fixture" }] },
    };
    const config = { sponsor_videos: { fixture: "/uploads/fixture.mp4" }, showTimer: false, title: "Saved Title" };
    applyGeneratedSlideDefinitionConfig(slides, [
      { slideKey: "slide_37_champions", config }, { slideKey: "slide_18_silver_club", config },
      { slideKey: "unrelated_rules", config: { people: [{ name: "Saved Person" }], memberFields: { company: true } } },
    ]);
    expect(slides.slide_37_champions).toEqual({ showTimer: false, title: "Saved Title" });
    expect(slides.slide_18_silver_club).toEqual({ people: [{ name: "Fixture" }], ...config });
    expect(slides.unrelated_rules).toEqual({ people: [{ name: "Saved Person" }], memberFields: { company: true } });
  });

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
  it("lets role-generated people win over stale saved people on One Plus and VP Announcement", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_21c_one_plus: { people: [{ name: "Role member" }], title: "One Plus" },
      slide_67_vp_announcement: { name: "Role VP", photo: "/uploads/vp.jpg" },
    };

    applyGeneratedSlideDefinitionConfig(slides, [
      {
        slideKey: "slide_21c_one_plus",
        config: { people: [{ name: "Hand-typed stale name" }], accent: "#123456" },
      },
      {
        slideKey: "slide_67_vp_announcement",
        config: { name: "Stale VP", photo: "", accent: "#654321" },
      },
    ]);

    expect(slides.slide_21c_one_plus).toEqual({
      people: [{ name: "Role member" }],
      title: "One Plus",
      accent: "#123456",
    });
    expect(slides.slide_67_vp_announcement).toEqual({
      name: "Role VP",
      photo: "/uploads/vp.jpg",
      accent: "#654321",
    });
  });
});
