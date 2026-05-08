// tests/unit/slide-numbering-champions-auto.test.mjs
//
// R11 M35 (champions_auto) regression: slide_37_champions used to count one
// rendered slide per champion category (RULES_BASED isMultiSlide branch).
// After M35 the Python builder renders ALL champion winners on a SINGLE
// grid slide (champions_auto template, layouts for 0..6 members on one
// slide). Node-side numbering MUST therefore also count champions as 1
// when data is present, 0 otherwise — otherwise /slide-manager's last
// slide number drifts above the actual deck position by (rawCount - 1).
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";

const baseDef = {
  isEnabled: true,
  slideType: "RULES_BASED",
  templateKey: "",
};

test("computeSlideNumberingPure: champions counts as 1 slide when data exists (champions_auto grid)", () => {
  // The caller — fetchSlideNumbering — should pass count=1 (NOT raw winner count)
  // because Python's champions_auto renders every champion on one slide.
  const ranges = computeSlideNumberingPure(
    [
      { ...baseDef, slideKey: "before" },
      { ...baseDef, slideKey: "slide_37_champions" },
      { ...baseDef, slideKey: "after" },
    ],
    { before: 1, slide_37_champions: 1, after: 1 },
  );
  assert.deepEqual(ranges.slide_37_champions, { start: 2, end: 2 });
  assert.deepEqual(ranges.after, { start: 3, end: 3 });
});

test("computeSlideNumberingPure: champions emits 0 positions when there is no data", () => {
  const ranges = computeSlideNumberingPure(
    [
      { ...baseDef, slideKey: "before" },
      { ...baseDef, slideKey: "slide_37_champions" },
      { ...baseDef, slideKey: "after" },
    ],
    { before: 1, slide_37_champions: 0, after: 1 },
  );
  assert.deepEqual(ranges.slide_37_champions, { start: 0, end: 0 });
  assert.deepEqual(ranges.after, { start: 2, end: 2 });
});
