import { describe, expect, it } from "vitest";
import {
  isKronosLt19LogoChapter,
  isKronosReferenceChapter,
  KRONOS_LT19_LOGO_PATH,
} from "../chapter-public-logo";

describe("isKronosLt19LogoChapter", () => {
  it("is true only for slug kronos", () => {
    expect(isKronosLt19LogoChapter("kronos")).toBe(true);
    expect(isKronosLt19LogoChapter("Kronos")).toBe(true);
  });

  it("is false for staging clones and other chapters", () => {
    expect(isKronosLt19LogoChapter("test-kronos")).toBe(false);
    expect(isKronosLt19LogoChapter("test_kronos")).toBe(false);
    expect(isKronosLt19LogoChapter("titans")).toBe(false);
  });

  it("ignores isReferenceChapter for legacy helper", () => {
    expect(isKronosReferenceChapter("titans", true)).toBe(false);
    expect(isKronosReferenceChapter("kronos", false)).toBe(true);
  });
});

describe("KRONOS_LT19_LOGO_PATH", () => {
  it("points at bundled Kronos mark", () => {
    expect(KRONOS_LT19_LOGO_PATH).toBe("/images/chapter-logo.png");
  });
});
