import { describe, expect, it } from "vitest";
import {
  isKronosReferenceChapter,
  KRONOS_LT19_LOGO_PATH,
} from "../chapter-public-logo";

describe("isKronosReferenceChapter", () => {
  it("is true for reference flag or kronos slugs", () => {
    expect(isKronosReferenceChapter("kronos", false)).toBe(true);
    expect(isKronosReferenceChapter("test-kronos", false)).toBe(true);
    expect(isKronosReferenceChapter("titans", true)).toBe(true);
  });

  it("is false for other chapters", () => {
    expect(isKronosReferenceChapter("titans", false)).toBe(false);
    expect(isKronosReferenceChapter("test_kronos", false)).toBe(false);
  });
});

describe("KRONOS_LT19_LOGO_PATH", () => {
  it("points at bundled Kronos mark", () => {
    expect(KRONOS_LT19_LOGO_PATH).toBe("/images/chapter-logo.png");
  });
});
