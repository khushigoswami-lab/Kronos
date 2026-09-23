// @vitest-environment node
import { describe, test, expect } from "vitest";
import {
  bniChapterNamesMatch,
  normalizeBniChapterName,
} from "../browser/chapter-select";

describe("normalizeBniChapterName", () => {
  test("strips BNI prefix and lowercases", () => {
    expect(normalizeBniChapterName("BNI Poseidon")).toBe("poseidon");
    expect(normalizeBniChapterName("  Ganicus  ")).toBe("ganicus");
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
