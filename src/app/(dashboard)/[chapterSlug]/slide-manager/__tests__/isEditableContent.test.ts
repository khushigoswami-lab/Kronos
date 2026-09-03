import { describe, it, expect } from "vitest";

import { isEditableContent } from "../isEditableContent";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function makeSlide(
  slideType: SlideDefinition["slideType"],
  isCustom = false,
): Pick<SlideDefinition, "slideType" | "isCustom"> {
  return { slideType, isCustom };
}

describe("isEditableContent (slide-manager Pencil-button gate)", () => {
  it("returns true for DATA_DRIVEN slides (e.g., Title Sponsor Video, image_slide rows)", () => {
    expect(isEditableContent(makeSlide("DATA_DRIVEN"))).toBe(true);
  });

  it("returns true for STATIC slides — Silver Sponsor A-F video upload (Round 5 N3)", () => {
    expect(isEditableContent(makeSlide("STATIC"))).toBe(true);
  });

  it("returns true for DESIGNATION slides only when custom (R12 — admin-added DESIGNATION rows)", () => {
    expect(isEditableContent(makeSlide("DESIGNATION", true))).toBe(true);
  });

  it("returns false for non-custom DESIGNATION slides (configured in Designations editor)", () => {
    expect(isEditableContent(makeSlide("DESIGNATION", false))).toBe(false);
  });

  it("returns false for RULES_BASED slides (rule-coupled, no inline edit)", () => {
    expect(isEditableContent(makeSlide("RULES_BASED"))).toBe(false);
  });

  it("treats Silver Sponsor A video slide (STATIC, non-custom) as editable", () => {
    // Mirrors src/lib/ppt-slides.ts seed shape for slide_07a_silver_sponsor_a_video.
    const silverAVideo = {
      slideType: "STATIC" as const,
      isCustom: false,
    };
    expect(isEditableContent(silverAVideo)).toBe(true);
  });

  it("treats a custom DESIGNATION slide (e.g. 'Dhurandhar of Kronos') as editable", () => {
    expect(isEditableContent({ slideType: "DESIGNATION", isCustom: true })).toBe(true);
  });

  it("treats slide_58_referral_last_month as editable (for Auto-Fetch vs Manual)", () => {
    expect(
      isEditableContent({
        slideType: "RULES_BASED",
        isCustom: false,
        slideKey: "slide_58_referral_last_month",
      }),
    ).toBe(true);
  });
});
