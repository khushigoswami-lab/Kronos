import { describe, it, expect } from "vitest";
import {
  applySlideStyleOverrides,
  __SLIDE_STYLE_OVERRIDES_FOR_TEST,
} from "../slide-style-overrides";

describe("applySlideStyleOverrides", () => {
  it("injects 14pt BLACK bold + layout overrides into slide_12_membership_committee when present", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_12_membership_committee: {
        title: "Membership Committee",
        people: [{ name: "X", role: "Y", photo: "" }],
      },
    };
    applySlideStyleOverrides(slides);
    const s = slides.slide_12_membership_committee;
    expect(s.name_pt).toBe(14);
    expect(s.role_pt).toBe(14);
    expect(s.role_color).toBe("black");
    expect(s.role_bold).toBe(true);
    expect(s.t_reserve).toBe(0.55);
    expect(s.ph_override).toBe(1.7);
    // original fields preserved
    expect(s.title).toBe("Membership Committee");
    expect(Array.isArray(s.people)).toBe(true);
  });

  it("injects overrides into slide_17_extended_lt with distinct ph_override (1.45)", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_17_extended_lt: { title: "Extended LT" },
    };
    applySlideStyleOverrides(slides);
    expect(slides.slide_17_extended_lt.name_pt).toBe(14);
    expect(slides.slide_17_extended_lt.role_pt).toBe(14);
    expect(slides.slide_17_extended_lt.ph_override).toBe(1.45);
    expect(slides.slide_17_extended_lt.role_color).toBe("black");
  });

  it("is a no-op for slides not in the override map", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_07_silver_sponsors: { title: "Silver Sponsors", people: [] },
      slide_46_weekly_presentation__1: { name: "A" },
    };
    const before = JSON.stringify(slides);
    applySlideStyleOverrides(slides);
    expect(JSON.stringify(slides)).toBe(before);
  });

  it("is a no-op when override target slide is missing from the dict", () => {
    const slides: Record<string, Record<string, unknown>> = {
      slide_07_silver_sponsors: { title: "Silver Sponsors" },
    };
    applySlideStyleOverrides(slides);
    // neither MC nor ELT were present; no new keys should be added
    expect(slides.slide_12_membership_committee).toBeUndefined();
    expect(slides.slide_17_extended_lt).toBeUndefined();
  });

  it("override map covers exactly the two slides documented in the design", () => {
    expect(Object.keys(__SLIDE_STYLE_OVERRIDES_FOR_TEST).sort()).toEqual([
      "slide_12_membership_committee",
      "slide_17_extended_lt",
    ]);
  });
});
