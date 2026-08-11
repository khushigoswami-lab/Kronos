// Unit tests for computeSlideNumberingPure() — the pure-logic function that
// assigns cumulative rendered-slide positions to each SlideDefinition in
// display order, given per-slide render counts.
//
// Run with: node --test tests/unit/slide-numbering.test.mjs
// The implementation ships as a .mjs sibling so node:test can import it
// without a TypeScript runtime. The sibling .ts wrapper re-exports it.

import { test } from "node:test";
import assert from "node:assert/strict";

import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";

// ── Core behaviour ──────────────────────────────────────────────────────────

test("empty input yields empty map", () => {
  assert.deepEqual(computeSlideNumberingPure([], {}), {});
});

test("single enabled slide with count 1 gets Slide 1", () => {
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
  ];
  const counts = { slide_01_welcome: 1 };
  assert.deepEqual(computeSlideNumberingPure(defs, counts), {
    slide_01_welcome: { start: 1, end: 1 },
  });
});

test("several single-render slides get sequential positions", () => {
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
    { slideKey: "slide_02_mission", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
    { slideKey: "slide_03_purpose", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
  ];
  const counts = { slide_01_welcome: 1, slide_02_mission: 1, slide_03_purpose: 1 };
  assert.deepEqual(computeSlideNumberingPure(defs, counts), {
    slide_01_welcome: { start: 1, end: 1 },
    slide_02_mission: { start: 2, end: 2 },
    slide_03_purpose: { start: 3, end: 3 },
  });
});

test("multi-render slide (DESIGNATION overflow) gets a range", () => {
  // slide_17 produces 3 rendered slides (15 members / maxPerSlide=5 → 3 chunks)
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
    { slideKey: "slide_17_extended_lt", slideType: "DESIGNATION", templateKey: "multi_person", isEnabled: true },
    { slideKey: "slide_20_closing", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
  ];
  const counts = {
    slide_01_welcome: 1,
    slide_17_extended_lt: 3,
    slide_20_closing: 1,
  };
  // C27.2: result also contains __2/__3 overflow keys; check base keys by name.
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["slide_01_welcome"], { start: 1, end: 1 });
  assert.deepEqual(result["slide_17_extended_lt"], { start: 2, end: 4 });
  assert.deepEqual(result["slide_20_closing"], { start: 5, end: 5 });
});

test("weekly-presentation style slide with 85 active members spans 85 positions", () => {
  const defs = [
    { slideKey: "slide_45_intro", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
    { slideKey: "slide_46_weekly_presentation", slideType: "DATA_DRIVEN", templateKey: "weekly_presentation", isEnabled: true },
    { slideKey: "slide_47_outro", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
  ];
  const counts = {
    slide_45_intro: 1,
    slide_46_weekly_presentation: 85,
    slide_47_outro: 1,
  };
  // C27.2: result also contains __2..__85 overflow keys; check base keys by name.
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["slide_45_intro"], { start: 1, end: 1 });
  assert.deepEqual(result["slide_46_weekly_presentation"], { start: 2, end: 86 });
  assert.deepEqual(result["slide_47_outro"], { start: 87, end: 87 });
});

// ── Disabled slides: skipped entirely (no slot) ─────────────────────────────

test("disabled slides are skipped and do not consume positions", () => {
  const defs = [
    { slideKey: "slide_a", slideType: "STATIC", templateKey: "t", isEnabled: true },
    { slideKey: "slide_b", slideType: "STATIC", templateKey: "t", isEnabled: false },
    { slideKey: "slide_c", slideType: "STATIC", templateKey: "t", isEnabled: true },
  ];
  const counts = { slide_a: 1, slide_b: 1, slide_c: 1 };
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result.slide_a, { start: 1, end: 1 });
  assert.deepEqual(result.slide_c, { start: 2, end: 2 });
  // Disabled row gets a zero-range marker (UI renders as "—")
  assert.deepEqual(result.slide_b, { start: 0, end: 0 });
});

// ── Zero-count enabled slides: zero-range marker, no position consumed ──────

test("enabled slide with count=0 (e.g. empty role) gets zero-range and consumes no positions", () => {
  const defs = [
    { slideKey: "slide_a", slideType: "STATIC", templateKey: "t", isEnabled: true },
    { slideKey: "slide_b", slideType: "DESIGNATION", templateKey: "multi_person", isEnabled: true },
    { slideKey: "slide_c", slideType: "STATIC", templateKey: "t", isEnabled: true },
  ];
  // slide_b has no assigned members → 0 rendered slides
  const counts = { slide_a: 1, slide_b: 0, slide_c: 1 };
  assert.deepEqual(computeSlideNumberingPure(defs, counts), {
    slide_a: { start: 1, end: 1 },
    slide_b: { start: 0, end: 0 },
    slide_c: { start: 2, end: 2 },
  });
});

// ── Missing count: defaults to 1 (safe fallback for unknown slides) ─────────

test("missing count in map defaults to 1 per enabled slide", () => {
  const defs = [
    { slideKey: "slide_a", slideType: "STATIC", templateKey: "t", isEnabled: true },
    { slideKey: "slide_b", slideType: "STATIC", templateKey: "t", isEnabled: true },
  ];
  const counts = {}; // no entries — unknown slides fall back to 1
  assert.deepEqual(computeSlideNumberingPure(defs, counts), {
    slide_a: { start: 1, end: 1 },
    slide_b: { start: 2, end: 2 },
  });
});

// ── Order preserved: rows are numbered in the order given ───────────────────

test("positions follow the display order of the input list", () => {
  const defs = [
    { slideKey: "z", slideType: "STATIC", templateKey: "t", isEnabled: true },
    { slideKey: "a", slideType: "STATIC", templateKey: "t", isEnabled: true },
    { slideKey: "m", slideType: "STATIC", templateKey: "t", isEnabled: true },
  ];
  const counts = { z: 2, a: 1, m: 3 };
  // C27.2: result also contains __2 overflow keys; check base keys by name.
  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["z"], { start: 1, end: 2 });
  assert.deepEqual(result["a"], { start: 3, end: 3 });
  assert.deepEqual(result["m"], { start: 4, end: 6 });
});

// ── Rules-based zero-count fallback ─────────────────────────────────────────
//
// RULES_BASED slides (e.g. slide_21_green_smiley) don't render anything when
// the underlying data has zero qualifiers. The TS wrapper passes 0 for those
// counts; this test locks in that the pure function emits the sentinel
// {start: 0, end: 0} and continues numbering siblings without gaps.

test("zero-count rule-based slides get {start: 0, end: 0}", () => {
  const defs = [
    { slideKey: "slide_01", isEnabled: true, slideType: "STATIC" },
    { slideKey: "slide_21_green_smiley", isEnabled: true, slideType: "RULES_BASED" }, // count=0
    { slideKey: "slide_02", isEnabled: true, slideType: "STATIC" },
  ];
  const counts = {
    slide_01: 1,
    slide_21_green_smiley: 0,
    slide_02: 1,
  };
  const r = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(r["slide_01"], { start: 1, end: 1 });
  assert.deepEqual(r["slide_21_green_smiley"], { start: 0, end: 0 });
  assert.deepEqual(r["slide_02"], { start: 2, end: 2 }); // skipped the zero one
});

// ── Realistic mixed scenario ────────────────────────────────────────────────

test("realistic mixed: static + overflowing designation + per-member data-driven", () => {
  const defs = [
    { slideKey: "slide_01_welcome", slideType: "STATIC", templateKey: "welcome", isEnabled: true },
    { slideKey: "slide_11_leadership_team", slideType: "DESIGNATION", templateKey: "multi_person", isEnabled: true },
    { slideKey: "slide_17_extended_lt", slideType: "DESIGNATION", templateKey: "multi_person", isEnabled: true },
    { slideKey: "slide_disabled", slideType: "STATIC", templateKey: "t", isEnabled: false },
    { slideKey: "slide_46_weekly_presentation", slideType: "DATA_DRIVEN", templateKey: "weekly_presentation", isEnabled: true },
    { slideKey: "slide_99_thanks", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
  ];
  const counts = {
    slide_01_welcome: 1,
    slide_11_leadership_team: 1, // 6 members, fits on one slide
    slide_17_extended_lt: 3, // 15 members, splits into 3 chunks
    slide_disabled: 1, // ignored
    slide_46_weekly_presentation: 85, // 85 active members
    slide_99_thanks: 1,
  };
  const result = computeSlideNumberingPure(defs, counts);
  // Check base-key positions (unchanged from pre-C27.2).
  // C27.2: the result also contains __2/__3/… overflow keys — not checked
  // exhaustively here; see slide-numbering-pagination.test.mjs for that.
  assert.deepEqual(result["slide_01_welcome"], { start: 1, end: 1 });
  assert.deepEqual(result["slide_11_leadership_team"], { start: 2, end: 2 });
  assert.deepEqual(result["slide_17_extended_lt"], { start: 3, end: 5 });
  assert.deepEqual(result["slide_disabled"], { start: 0, end: 0 });
  assert.deepEqual(result["slide_46_weekly_presentation"], { start: 6, end: 90 });
  assert.deepEqual(result["slide_99_thanks"], { start: 91, end: 91 });
});

test("empty Triple consumes no position while populated Four consumes one", () => {
  const result = computeSlideNumberingPure(
    [
      { slideKey: "slide_20_double_diamond_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_20a_triple_diamond_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_20b_four_diamonds_club", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
      { slideKey: "slide_21_green_smiley", slideType: "RULES_BASED", templateKey: "multi_person", isEnabled: true },
    ],
    {
      slide_20_double_diamond_club: 1,
      slide_20a_triple_diamond_club: 0,
      slide_20b_four_diamonds_club: 1,
      slide_21_green_smiley: 1,
    },
  );

  assert.deepEqual(result.slide_20_double_diamond_club, { start: 1, end: 1 });
  assert.deepEqual(result.slide_20a_triple_diamond_club, { start: 0, end: 0 });
  assert.deepEqual(result.slide_20b_four_diamonds_club, { start: 2, end: 2 });
  assert.deepEqual(result.slide_21_green_smiley, { start: 3, end: 3 });
});
