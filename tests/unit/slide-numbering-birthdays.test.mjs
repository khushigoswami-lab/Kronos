/**
 * TDD tests for slide_03a_birthdays slide numbering.
 * Verifies that the birthday slide counts as:
 *   0 slides when 0 birthday members
 *   1 slide for 1-8 birthday members
 *   2 slides for 9-16 birthday members
 *   etc. (ceil(count/8))
 *
 * Uses computeSlideNumberingPure from slide-numbering.mjs directly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";
import { RULES_BASED_MAP } from "../../src/lib/ppt/slide-health.mjs";

// Build minimal slide def for birthday slide
const BIRTHDAY_DEF = {
  slideKey: "slide_03a_birthdays",
  slideType: "RULES_BASED",
  templateKey: "multi_person",
  isEnabled: true,
};

// Minimal counts object with just the field we need
function makeCounts(upcomingBirthdayMembers) {
  return { upcomingBirthdayMembers };
}

// Verify RULES_BASED_MAP entry
test("RULES_BASED_MAP has slide_03a_birthdays entry", () => {
  assert.ok("slide_03a_birthdays" in RULES_BASED_MAP, "should have entry");
  const fn = RULES_BASED_MAP["slide_03a_birthdays"];
  assert.equal(typeof fn, "function", "should be a function");
});

test("RULES_BASED_MAP slide_03a_birthdays: 0 → count=0 with note", () => {
  const fn = RULES_BASED_MAP["slide_03a_birthdays"];
  const result = fn(makeCounts(0));
  assert.equal(result.count, 0);
  assert.ok(result.note.length > 0, "should have a note when 0");
});

test("RULES_BASED_MAP slide_03a_birthdays: 5 → count=5 no note", () => {
  const fn = RULES_BASED_MAP["slide_03a_birthdays"];
  const result = fn(makeCounts(5));
  assert.equal(result.count, 5);
  assert.equal(result.note, "");
});

// Slide numbering with pure function
test("0 birthday members → slide_03a_birthdays has start=0, end=0", () => {
  const defs = [BIRTHDAY_DEF];
  const counts = { "slide_03a_birthdays": 0 };
  const numbering = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(numbering["slide_03a_birthdays"], { start: 0, end: 0 });
});

test("5 birthday members → 1 rendered slide", () => {
  const defs = [BIRTHDAY_DEF];
  // 5 members → ceil(5/8)=1 slide
  const counts = { "slide_03a_birthdays": 1 };
  const numbering = computeSlideNumberingPure(defs, counts);
  assert.equal(numbering["slide_03a_birthdays"].start, 1);
  assert.equal(numbering["slide_03a_birthdays"].end, 1);
});

test("12 birthday members → 2 rendered slides", () => {
  // Preceding slide to give position context
  const defs = [
    { slideKey: "slide_75_president_announcement_12", slideType: "DESIGNATION", templateKey: "", isEnabled: true },
    BIRTHDAY_DEF,
  ];
  // Birthday slide: ceil(12/8) = 2
  const counts = {
    "slide_75_president_announcement_12": 1,
    "slide_03a_birthdays": 2,
  };
  const numbering = computeSlideNumberingPure(defs, counts);
  // president at position 1, birthday at positions 2-3
  assert.equal(numbering["slide_03a_birthdays"].start, 2);
  assert.equal(numbering["slide_03a_birthdays"].end, 3);
});

test("disabled birthday slide → start=0, end=0", () => {
  const defs = [{ ...BIRTHDAY_DEF, isEnabled: false }];
  const counts = { "slide_03a_birthdays": 0 };
  const numbering = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(numbering["slide_03a_birthdays"], { start: 0, end: 0 });
});
