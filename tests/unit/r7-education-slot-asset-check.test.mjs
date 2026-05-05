// Round 7 / M25 — Education Slot asset-check.
//
// The Education Slot uses templateKey="education_slot" which dispatches at
// render time to one of three Python builders depending on which asset the
// admin uploaded:
//   - video_path → build_video_slide (full-bleed)
//   - image      → build_image_slide (constrained, full_slide=false)
//   - pptx_path  → build_external_pptx_slide
//   - nothing    → SKIP — don't emit anything to the deck
//
// `slideHasMissingRequiredAsset` is the gate the deck-build routes consult
// to decide whether to flip a slide to disabled. For education_slot, the
// slide is "missing" iff NONE of video_path / image / pptx_path is set.
// title alone does NOT satisfy.
//
// Run with: node --test tests/unit/r7-education-slot-asset-check.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { slideHasMissingRequiredAsset } from "../../src/lib/ppt/slide-asset-check.mjs";

const KEY = "slide_34_education_slot";
const TPL = "education_slot";

test("education_slot with empty config → missing asset", () => {
  assert.equal(slideHasMissingRequiredAsset(KEY, TPL, {}), true);
});

test("education_slot with video_path → has asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset(KEY, TPL, { video_path: "/uploads/x.mp4" }),
    false
  );
});

test("education_slot with image → has asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset(KEY, TPL, { image: "/uploads/x.jpg" }),
    false
  );
});

test("education_slot with pptx_path → has asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset(KEY, TPL, { pptx_path: "/uploads/x.pptx" }),
    false
  );
});

test("education_slot with title only → missing asset (title doesn't satisfy)", () => {
  assert.equal(
    slideHasMissingRequiredAsset(KEY, TPL, { title: "foo" }),
    true
  );
});
