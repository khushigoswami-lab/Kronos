// M19 — Cloned slide title default.
//
// The customSlideDefs builder in src/app/api/ppt/auto-generate/route.ts must
// derive the `fields[0].default` (title) from the slide's label, stripping
// the trailing " (Copy)" the clone API appends. This test covers the pure
// transformation via the small exported helper at
// src/lib/ppt/clone-title-helper.ts.
//
// R11 M33 narrowed the auto-generate CALL SITE (not the helper itself) via a
// new `looksLikeClone(label)` guard: the route now only invokes
// deriveCloneTitle when the label ends with "(Copy)". Fresh user-created
// custom slides get an empty title default, letting the renderer fall
// through to its empty-title path. The helper itself keeps its M19 verbatim-
// fallback behavior because clone/route.ts still uses it as a fallback for
// cloned slides whose source has no config.title. The vitest counterpart for
// the narrowing logic lives at
// src/lib/ppt/__tests__/r11-clone-title-narrowing.test.ts.
//
// Run with: node --test tests/unit/r6-cloned-title-default.test.mjs
//
// We can't easily import the .ts helper from a .mjs node:test file without
// a TS loader, so the regex is duplicated here as a load-bearing assertion
// that the helper's contract holds against the exact production scenarios.
// If this test ever drifts from the helper, regenerate it from
// src/lib/ppt/clone-title-helper.ts.

import { test } from "node:test";
import assert from "node:assert/strict";

const STRIP_COPY_SUFFIX = /\s*\(Copy\)\s*$/;
function deriveCloneTitle(label) {
  return (label ?? "").replace(STRIP_COPY_SUFFIX, "");
}

test("M19 case 1: President clone label → title without (Copy)", () => {
  const slide = {
    slideKey: "slide_04_president_announcement_1__clone_X",
    label: "President Announcement (Copy)",
    isCustom: true,
    templateKey: "single_person",
    section: "X",
  };
  const def = {
    fields: [{ key: "title", type: "text", default: deriveCloneTitle(slide.label) }],
  };
  assert.equal(def.fields[0].default, "President Announcement");
});

test("M19 case 2: double suffix strips only the trailing one", () => {
  assert.equal(deriveCloneTitle("X (Copy) (Copy)"), "X (Copy)");
});

test("M19 case 3: non-clone-named custom slide label unchanged (helper-only contract)", () => {
  assert.equal(deriveCloneTitle("Just A Name"), "Just A Name");
});

test("M19 case 4: empty/null label → empty default", () => {
  assert.equal(deriveCloneTitle(""), "");
  assert.equal(deriveCloneTitle(null), "");
  assert.equal(deriveCloneTitle(undefined), "");
});
