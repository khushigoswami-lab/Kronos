import { describe, it, expect } from "vitest";
import { deriveCloneTitle } from "../clone-title-helper";

describe("deriveCloneTitle (M19)", () => {
  it("strips trailing ' (Copy)' from a President clone label", () => {
    expect(deriveCloneTitle("President Announcement (Copy)")).toBe(
      "President Announcement",
    );
  });

  it("strips ONLY the most-recent ' (Copy)' suffix — preserves lineage", () => {
    // Multiple clones of the same source progressively accumulate suffixes.
    // We strip just one so the remaining " (Copy)" markers reflect ancestry.
    expect(deriveCloneTitle("X (Copy) (Copy)")).toBe("X (Copy)");
  });

  it("returns a non-clone-named custom slide label unchanged", () => {
    // Helper itself is unchanged in R11 M33 (the narrowing happens at the
    // auto-generate call site via `looksLikeClone`). The clone/route.ts
    // caller still needs the verbatim-fallback behavior when the source
    // slide's label has no "(Copy)" suffix and no config.title.
    expect(deriveCloneTitle("Just A Name")).toBe("Just A Name");
  });

  it("returns empty string for empty label", () => {
    expect(deriveCloneTitle("")).toBe("");
  });

  it("returns empty string for null label", () => {
    expect(deriveCloneTitle(null)).toBe("");
  });

  it("returns empty string for undefined label", () => {
    expect(deriveCloneTitle(undefined)).toBe("");
  });

  it("ignores '(Copy)' that is not at the end", () => {
    // Defensive: we should not accidentally rip out a mid-string substring.
    expect(deriveCloneTitle("(Copy) Birthday Announcement")).toBe(
      "(Copy) Birthday Announcement",
    );
  });
});
