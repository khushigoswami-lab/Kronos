// @vitest-environment node
import { describe, test, expect } from "vitest";
import {
  bniChapterNamesMatch,
  normalizeBniChapterName,
  pickChapterDropdownIndex,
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
