// @vitest-environment node
import { describe, test, expect } from "vitest";
import {
  bniChapterNamesMatch,
  normalizeBniChapterName,
  pickChapterDropdownIndex,
  readChapterFromToolbarValues,
  resolveRequestedChapterFromAvailable,
  findRequestedChapterInAvailable,
  isStructuralScopeLabel,
} from "../browser/chapter-select";

describe("normalizeBniChapterName", () => {
  test("strips BNI prefix and lowercases", () => {
    expect(normalizeBniChapterName("BNI Poseidon")).toBe("poseidon");
    expect(normalizeBniChapterName("  Ganicus  ")).toBe("ganicus");
  });
});

describe("pickChapterDropdownIndex", () => {
  test("uses third dropdown when toolbar has country/region/chapter", () => {
    expect(pickChapterDropdownIndex(3)).toBe(2);
    expect(pickChapterDropdownIndex(4)).toBe(2);
  });

  test("falls back to last dropdown when fewer than three", () => {
    expect(pickChapterDropdownIndex(1)).toBe(0);
    expect(pickChapterDropdownIndex(2)).toBe(1);
  });
});

describe("bniChapterNamesMatch", () => {
  test("matches equivalent labels", () => {
    expect(bniChapterNamesMatch("Poseidon", "BNI Poseidon")).toBe(true);
    expect(bniChapterNamesMatch("Ganicus", "ganicus")).toBe(true);
  });

  test("rejects mismatched labels", () => {
    expect(bniChapterNamesMatch("Poseidon", "Ganicus")).toBe(false);
    expect(bniChapterNamesMatch(null, "Poseidon")).toBe(false);
  });
});

describe("isStructuralScopeLabel", () => {
  test("recognizes country/region/chapter UI labels without hardcoding chapter names", () => {
    expect(isStructuralScopeLabel("Country")).toBe(true);
    expect(isStructuralScopeLabel("Region")).toBe(true);
    expect(isStructuralScopeLabel("Chapter")).toBe(true);
    expect(isStructuralScopeLabel("Please Select")).toBe(true);
    expect(isStructuralScopeLabel("Poseidon")).toBe(false);
    expect(isStructuralScopeLabel("Ganicus")).toBe(false);
  });
});

describe("readChapterFromToolbarValues", () => {
  test("reads the chapter slot from a country/region/chapter toolbar triad", () => {
    expect(
      readChapterFromToolbarValues(["Some Country", "Some Region", "Alpha Chapter"])
    ).toBe("Alpha Chapter");
  });

  test("skips structural placeholders when finding the active chapter", () => {
    expect(
      readChapterFromToolbarValues(["Country", "Region", "Beta"])
    ).toBe("Beta");
  });
});

describe("findRequestedChapterInAvailable", () => {
  test("returns null when the open menu is a region list, not chapters", () => {
    expect(
      findRequestedChapterInAvailable("Poseidon", ["Ahmedabad West"])
    ).toBeNull();
  });

  test("returns the matching chapter option when present", () => {
    expect(
      findRequestedChapterInAvailable("Poseidon", ["Ganicus", "BNI Poseidon"])
    ).toBe("BNI Poseidon");
  });
});

describe("resolveRequestedChapterFromAvailable", () => {
  test("selects the requested chapter from dynamically listed options", () => {
    expect(
      resolveRequestedChapterFromAvailable("Poseidon", [
        "Ganicus",
        "BNI Poseidon",
        "Kronos",
      ])
    ).toBe("BNI Poseidon");
  });

  test("throws when requested chapter is not available to the account", () => {
    expect(() =>
      resolveRequestedChapterFromAvailable("Missing Chapter", ["Ganicus", "Poseidon"])
    ).toThrow(/not available/i);
  });

  test("supports switching between multiple chapters for the same login", () => {
    const available = ["Ganicus", "Poseidon", "Kronos"];
    expect(resolveRequestedChapterFromAvailable("Ganicus", available)).toBe("Ganicus");
    expect(resolveRequestedChapterFromAvailable("Poseidon", available)).toBe("Poseidon");
    expect(resolveRequestedChapterFromAvailable("Kronos", available)).toBe("Kronos");
  });
});
