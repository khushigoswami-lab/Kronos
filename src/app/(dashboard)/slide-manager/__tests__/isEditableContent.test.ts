import { describe, it, expect } from "vitest";

import { isEditableContent } from "../isEditableContent";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function makeSlide(slideType: SlideDefinition["slideType"]): Pick<SlideDefinition, "slideType"> {
  return { slideType };
}

describe("isEditableContent (slide-manager Pencil-button gate)", () => {
  it("returns true for DATA_DRIVEN slides (e.g., Title Sponsor Video, image_slide rows)", () => {
    expect(isEditableContent(makeSlide("DATA_DRIVEN"))).toBe(true);
  });

  it("returns true for STATIC slides — Silver Sponsor A-F video upload (Round 5 N3)", () => {
    expect(isEditableContent(makeSlide("STATIC"))).toBe(true);
  });

  it("returns false for DESIGNATION slides (configured in Designations editor)", () => {
    expect(isEditableContent(makeSlide("DESIGNATION"))).toBe(false);
  });

  it("returns false for RULES_BASED slides (rule-coupled, no inline edit)", () => {
    expect(isEditableContent(makeSlide("RULES_BASED"))).toBe(false);
  });

  it("treats Silver Sponsor A video slide (STATIC) as editable", () => {
    // Mirrors src/lib/ppt-slides.ts seed shape for slide_07a_silver_sponsor_a_video.
    const silverAVideo = {
      slideType: "STATIC" as const,
    };
    expect(isEditableContent(silverAVideo)).toBe(true);
  });
});
