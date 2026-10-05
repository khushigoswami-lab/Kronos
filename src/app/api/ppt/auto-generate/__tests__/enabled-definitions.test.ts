import { describe, expect, it } from "vitest";
import { applyAutoGeneratePayloadVisibility } from "../enabled-definitions";

describe("applyAutoGeneratePayloadVisibility", () => {
  it("uses the final slides payload for Diamond visibility without changing other enabled rules", () => {
    expect(
      applyAutoGeneratePayloadVisibility(
        "slide_20a_triple_diamond_club",
        true,
        { title: "Triple Diamond Club" },
      ),
    ).toBe(false);
    expect(
      applyAutoGeneratePayloadVisibility(
        "slide_20b_four_diamonds_club",
        true,
        { people: [{}] },
      ),
    ).toBe(true);
    expect(
      applyAutoGeneratePayloadVisibility("slide_21b_5_consecutive_months", true, {}),
    ).toBe(true);
    expect(
      applyAutoGeneratePayloadVisibility(
        "slide_20a_triple_diamond_club",
        false,
        { people: [{}] },
      ),
    ).toBe(false);
  });

  it("hides the birthday slide when the final payload has no people", () => {
    expect(applyAutoGeneratePayloadVisibility("slide_03a_birthdays", true, undefined)).toBe(false);
    expect(
      applyAutoGeneratePayloadVisibility("slide_03a_birthdays", true, { title: "Birthday Announcement" }),
    ).toBe(false);
    expect(
      applyAutoGeneratePayloadVisibility("slide_03a_birthdays", true, { people: [{ name: "A" }] }),
    ).toBe(true);
    expect(
      applyAutoGeneratePayloadVisibility("slide_03a_birthdays", false, { people: [{ name: "A" }] }),
    ).toBe(false);
  });
});
