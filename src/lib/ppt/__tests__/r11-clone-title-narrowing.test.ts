// R11 / M33 — clone-title narrowing.
//
// Pre-R11 (M19): the auto-generate route called deriveCloneTitle on every
// custom slide's label. For fresh user-created custom slides (e.g. "Just a
// slide"), the helper returned the label verbatim, so the row label silently
// leaked into the rendered deck as the slide title. Surprising users.
//
// R11 M33: introduce `looksLikeClone(label)` as a guard. The auto-generate
// caller derives a title ONLY when the label looks like a clone (ends in
// "(Copy)" with optional surrounding whitespace). For non-clone labels we
// pass empty, letting the renderer fall through to its empty-title default.
//
// `deriveCloneTitle` itself keeps its original M19 behavior so the
// clone/route.ts caller (which uses it as a fallback when the SOURCE has no
// config.title) still produces a sensible title. The narrowing lives at the
// auto-generate call-site, not inside the helper.
import { describe, it, expect } from "vitest";
import {
  deriveCloneTitle,
  looksLikeClone,
} from "../clone-title-helper";

describe("R11 M33 — looksLikeClone guard", () => {
  it("clone label 'My Slide (Copy)' is recognized", () => {
    expect(looksLikeClone("My Slide (Copy)")).toBe(true);
  });

  it("non-clone label 'Just a slide' is not recognized", () => {
    expect(looksLikeClone("Just a slide")).toBe(false);
  });

  it("nested clone 'Foo (Copy) (Copy)' is recognized (still a clone)", () => {
    expect(looksLikeClone("Foo (Copy) (Copy)")).toBe(true);
  });

  it("empty / null / undefined label is not a clone", () => {
    expect(looksLikeClone("")).toBe(false);
    expect(looksLikeClone(null)).toBe(false);
    expect(looksLikeClone(undefined)).toBe(false);
  });

  it("trailing whitespace after '(Copy)' is tolerated", () => {
    expect(looksLikeClone("Bar (Copy)  ")).toBe(true);
  });

  it("'(Copy)' that is NOT at the end is NOT a clone label", () => {
    expect(looksLikeClone("(Copy) Birthday Announcement")).toBe(false);
  });
});

describe("R11 M33 — narrowed call-site behavior (looksLikeClone + deriveCloneTitle)", () => {
  // Mirror the gate the auto-generate route applies: only call
  // deriveCloneTitle when looksLikeClone(label) is true. Otherwise empty.
  function narrowedTitleDefault(label?: string | null): string {
    return looksLikeClone(label) ? deriveCloneTitle(label) : "";
  }

  it("'My Slide (Copy)' → derived title 'My Slide'", () => {
    expect(narrowedTitleDefault("My Slide (Copy)")).toBe("My Slide");
  });

  it("'Just a slide' (no Copy) → empty (no derived title)", () => {
    expect(narrowedTitleDefault("Just a slide")).toBe("");
  });

  it("'Foo (Copy) (Copy)' → 'Foo (Copy)' (only trailing stripped)", () => {
    expect(narrowedTitleDefault("Foo (Copy) (Copy)")).toBe("Foo (Copy)");
  });

  it("empty / null / undefined → empty", () => {
    expect(narrowedTitleDefault("")).toBe("");
    expect(narrowedTitleDefault(null)).toBe("");
    expect(narrowedTitleDefault(undefined)).toBe("");
  });

  it("'(Copy) Foo' (leading marker) → empty (not a clone label)", () => {
    expect(narrowedTitleDefault("(Copy) Foo")).toBe("");
  });
});

describe("R11 M33 — deriveCloneTitle helper itself is unchanged (clone/route.ts contract)", () => {
  // The helper keeps its M19 behavior because clone/route.ts uses it as a
  // fallback for clones whose source has no config.title — even when the
  // source's label has no '(Copy)'. Narrowing happens at the call-site.
  it("strips trailing (Copy) when present", () => {
    expect(deriveCloneTitle("My Slide (Copy)")).toBe("My Slide");
  });

  it("returns label verbatim when no (Copy) suffix", () => {
    expect(deriveCloneTitle("Just A Name")).toBe("Just A Name");
  });

  it("strips only the trailing (Copy) for nested clones", () => {
    expect(deriveCloneTitle("X (Copy) (Copy)")).toBe("X (Copy)");
  });
});
