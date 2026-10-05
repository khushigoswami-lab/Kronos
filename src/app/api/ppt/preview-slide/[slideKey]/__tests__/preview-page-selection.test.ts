// @vitest-environment node
import { describe, expect, it } from "vitest";
import { selectGeneratedPreviewPage } from "@/lib/ppt/generated-preview-page";

describe("generated presentation preview selection", () => {
  it.each([
    ["slide_46_weekly_presentation", { member_id: "weekly-second", name: "Weekly Second" }],
    ["slide_66_referrals_testimonials", { member_id: "rnt-second", name: "R&T Second" }],
  ])("selects page two from %s _cards", (slideKey, expected) => {
    const first = { member_id: `${slideKey}-first`, name: "First" };
    const last = { member_id: `${slideKey}-last`, name: "Last" };
    const slides = {
      [slideKey]: { _cards: [first, expected, last] },
    };

    expect(selectGeneratedPreviewPage(slides, slideKey, 1)).toEqual(first);
    expect(selectGeneratedPreviewPage(slides, slideKey, 2)).toEqual(expected);
    expect(selectGeneratedPreviewPage(slides, slideKey, 3)).toEqual(last);
  });

  it("returns no presentation data outside its actual cards and preserves ordinary suffixed paging", () => {
    const slides = {
      slide_46_weekly_presentation: { _cards: [{ member_id: "weekly-only" }] },
      slide_37_champions: { marker: "base-page" },
      slide_37_champions__2: { marker: "overflow-page" },
    };

    expect(selectGeneratedPreviewPage(slides, "slide_46_weekly_presentation", 2)).toBeNull();
    expect(selectGeneratedPreviewPage(slides, "slide_46_weekly_presentation", 0)).toBeNull();
    expect(selectGeneratedPreviewPage(slides, "slide_37_champions", 2)).toEqual({ marker: "overflow-page" });
  });
});
