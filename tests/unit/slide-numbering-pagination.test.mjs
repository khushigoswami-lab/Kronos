// tests/unit/slide-numbering-pagination.test.mjs
//
// C27.2: Multi-page slide entries in the numbering output.
//
// When a SlideDefinition produces N>1 rendered slides (birthday paginated at
// 8/page, designation multi_person overflow, per-member slides, etc.), the
// numbering output should include individual __2, __3, … entries so the
// /slide-manager UI can show a numbered row for each actual PPT page.
//
// The BASE key keeps the existing range { start, end } so consumers that
// rely on it (e.g. "Slides 2–4") continue to work. The __2/__3 keys are
// NEW entries that let the UI render one labelled row per physical page.
//
// Run with: node --test tests/unit/slide-numbering-pagination.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";

// ── C27.2: multi-page pagination keys ────────────────────────────────────────

test("single-page slide: no __2 entry emitted", () => {
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
  ];
  const counts = { slide_01_welcome: 1 };
  const result = computeSlideNumberingPure(defs, counts);
  assert.ok(!("slide_01_welcome__2" in result), "__2 must not be emitted for a 1-page slide");
});

test("2-page slide: base key keeps range, __2 entry emitted with individual position", () => {
  // Birthday slide with 12 members → 2 pages: positions 1 and 2
  const defs = [
    { slideKey: "slide_03a_birthdays", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
  ];
  const counts = { slide_03a_birthdays: 2 };
  const result = computeSlideNumberingPure(defs, counts);

  // Base key: full range for the slide group (unchanged from pre-C27.2)
  assert.deepEqual(result["slide_03a_birthdays"], { start: 1, end: 2 });
  // __2 key: individual page 2
  assert.deepEqual(result["slide_03a_birthdays__2"], { start: 2, end: 2 });
});

test("3-page slide: base key keeps range, __2 and __3 entries emitted", () => {
  // silver_sponsor with 3 slots → 3 pages
  const defs = [
    { slideKey: "slide_07a_silver_sponsor_a", slideType: "DESIGNATION", templateKey: "sponsor_video_sequence", isEnabled: true },
  ];
  const counts = { slide_07a_silver_sponsor_a: 3 };
  const result = computeSlideNumberingPure(defs, counts);

  // Base key: full range
  assert.deepEqual(result["slide_07a_silver_sponsor_a"], { start: 1, end: 3 });
  // Page 2
  assert.deepEqual(result["slide_07a_silver_sponsor_a__2"], { start: 2, end: 2 });
  // Page 3
  assert.deepEqual(result["slide_07a_silver_sponsor_a__3"], { start: 3, end: 3 });
  // No __4
  assert.ok(!("slide_07a_silver_sponsor_a__4" in result), "__4 must not be emitted for a 3-page slide");
});

test("sibling slides after multi-page slide use correct sequential positions", () => {
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
    { slideKey: "slide_03a_birthdays", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
    { slideKey: "slide_05_mission", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
  ];
  const counts = { slide_01_welcome: 1, slide_03a_birthdays: 2, slide_05_mission: 1 };
  const result = computeSlideNumberingPure(defs, counts);

  // welcome: slide 1
  assert.deepEqual(result["slide_01_welcome"], { start: 1, end: 1 });
  // birthday: range 2-3
  assert.deepEqual(result["slide_03a_birthdays"], { start: 2, end: 3 });
  // birthday page 2: slide 3
  assert.deepEqual(result["slide_03a_birthdays__2"], { start: 3, end: 3 });
  // mission: slide 4 (position accounting unchanged)
  assert.deepEqual(result["slide_05_mission"], { start: 4, end: 4 });
});

test("disabled multi-page slide: no __2 entry emitted (zero-range only)", () => {
  const defs = [
    { slideKey: "slide_03a_birthdays", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: false },
  ];
  const counts = { slide_03a_birthdays: 2 };
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["slide_03a_birthdays"], { start: 0, end: 0 });
  assert.ok(!("slide_03a_birthdays__2" in result), "__2 must not be emitted for disabled slides");
});

test("zero-count multi-page slide: no __2 entry emitted (zero-range only)", () => {
  const defs = [
    { slideKey: "slide_03a_birthdays", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
  ];
  const counts = { slide_03a_birthdays: 0 };
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["slide_03a_birthdays"], { start: 0, end: 0 });
  assert.ok(!("slide_03a_birthdays__2" in result), "__2 must not be emitted for zero-count slides");
});

test("weekly presentation: base key has full range, __2..__N entries with individual positions", () => {
  // Per-member slides: 3 members to keep the test fast
  const defs = [
    { slideKey: "slide_46_weekly_presentation", slideType: "DATA_DRIVEN", templateKey: "weekly_presentation", isEnabled: true },
  ];
  const counts = { slide_46_weekly_presentation: 3 };
  const result = computeSlideNumberingPure(defs, counts);

  // Base key: full range
  assert.deepEqual(result["slide_46_weekly_presentation"], { start: 1, end: 3 });
  // __2 key: page 2
  assert.deepEqual(result["slide_46_weekly_presentation__2"], { start: 2, end: 2 });
  // __3 key: page 3
  assert.deepEqual(result["slide_46_weekly_presentation__3"], { start: 3, end: 3 });
  // No __4
  assert.ok(!("slide_46_weekly_presentation__4" in result));
});
