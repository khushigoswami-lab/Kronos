import { describe, expect, it } from "vitest";

import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import {
  PPT_DECK_TYPE_LABELS,
  PPT_DECK_TYPES,
  slideIdsForDeckType,
} from "@/lib/ppt/deck-type";

describe("ppt deck types", () => {
  it("defines the three supported deck types with user-facing labels", () => {
    expect(PPT_DECK_TYPES).toEqual([
      "WELCOME",
      "INTRO",
      "DEFAULT_MEETING_SEQUENCE",
    ]);
    expect(PPT_DECK_TYPE_LABELS).toEqual({
      WELCOME: "Welcome PPT",
      INTRO: "Intro PPT",
      DEFAULT_MEETING_SEQUENCE: "Default Meeting Sequence PPT",
    });
  });

  it("maps WELCOME to Opening slide ids from the catalog", () => {
    const expected = SLIDE_CATALOG
      .filter((slide) => slide.section === "Opening")
      .map((slide) => slide.id);

    expect([...slideIdsForDeckType("WELCOME")!]).toEqual(expected);
  });

  it("maps INTRO to Opening, Announcements & Sponsors, Leadership Team, and Post-Weekly ids", () => {
    const introSections = new Set([
      "Opening",
      "Announcements & Sponsors",
      "Leadership Team",
      "Post-Weekly",
    ]);
    const expected = SLIDE_CATALOG
      .filter((slide) => introSections.has(slide.section))
      .map((slide) => slide.id);

    expect([...slideIdsForDeckType("INTRO")!]).toEqual(expected);
  });

  it("maps DEFAULT_MEETING_SEQUENCE to all slides", () => {
    expect(slideIdsForDeckType("DEFAULT_MEETING_SEQUENCE")).toBeNull();
  });
});
