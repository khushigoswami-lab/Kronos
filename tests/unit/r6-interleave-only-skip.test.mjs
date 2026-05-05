// MR M21 (Round 6) — isInterleaveOnlySlide helper.
//
// Two slides in the catalog exist purely to feed an interleave step into a
// parent slide; rendering them standalone produces a blank/duplicate slide:
//
//   1. slide_46a_power_slots (templateKey="power_slot", Round 4 M8) — items
//      are interleaved into slide_46_weekly_presentation _cards.
//   2. slide_60a_fastest_finger_first (DESIGNATION, no own templateKey, so
//      resolves to "single_person" — same as many other slides) — assignments
//      are interleaved into slide_66_referrals_testimonials _cards.
//
// We can skip case 1 by templateKey (power_slot is unique to that slide), but
// case 2 must skip by slideKey because templateKey "single_person" is shared.
//
// /slide-manager numbering is preserved: slide-numbering.ts is intentionally
// untouched so admins still see the slide in the UI.

import { test } from "node:test";
import assert from "node:assert/strict";
import { isInterleaveOnlySlide } from "../../src/lib/ppt/slide-asset-check.mjs";

test("power_slot template is interleave-only (slide_46a_power_slots)", () => {
  assert.equal(
    isInterleaveOnlySlide("slide_46a_power_slots", "power_slot"),
    true,
    "slide_46a_power_slots's items are inserted into slide_46_weekly_presentation _cards; standalone render is a blank slide.",
  );
});

test("slide_60a_fastest_finger_first is interleave-only by slideKey", () => {
  assert.equal(
    isInterleaveOnlySlide("slide_60a_fastest_finger_first", "single_person"),
    true,
    "FFF resolves to single_person template (shared with many slides), so we must match by slideKey to suppress its standalone render.",
  );
});

test("regular weekly_presentation slide is NOT interleave-only", () => {
  assert.equal(
    isInterleaveOnlySlide("slide_46_weekly_presentation", "weekly_presentation"),
    false,
    "The parent slide that consumes the interleaved data must keep rendering.",
  );
});

test("arbitrary image_slide is NOT interleave-only", () => {
  assert.equal(
    isInterleaveOnlySlide("slide_99_anything", "image_slide"),
    false,
    "Only the two known interleave-only slides should be skipped.",
  );
});

test("slideKey wins over templateKey for FFF (sponsor_card variant)", () => {
  assert.equal(
    isInterleaveOnlySlide("slide_60a_fastest_finger_first", "sponsor_card"),
    true,
    "FFF must be skipped regardless of which template it currently resolves to — its data is always interleaved.",
  );
});
