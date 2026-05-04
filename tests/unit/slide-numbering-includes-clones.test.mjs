// Round 5 N2: cloned slides ("isCustom: true") that are enabled MUST appear
// in the slide-numbering output. The pure function `computeSlideNumberingPure`
// works off the def list it's given — so as long as callers (the API) don't
// filter out clones before passing in, clones get numbers like any other
// enabled row.
//
// This test pins that behaviour to prevent a future regression where someone
// might add an `isCustom` filter and accidentally exclude clones. It also
// pins the position math: a clone is numbered immediately after the row it
// follows in displayOrder (matching the API's clone insertion behaviour).

import { test } from "node:test";
import assert from "node:assert/strict";

import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";

test("an enabled custom clone receives its own numbering position", () => {
  const defs = [
    {
      slideKey: "slide_04_president_announcement_1",
      slideType: "DESIGNATION",
      templateKey: "sponsor_card",
      isEnabled: true,
    },
    {
      // Clone immediately after the source — same shape but isCustom:true and
      // a `__clone_<ts>` slideKey suffix.
      slideKey: "slide_04_president_announcement_1__clone_1777890502950",
      slideType: "DESIGNATION",
      templateKey: "sponsor_card",
      isEnabled: true,
    },
    {
      slideKey: "slide_05_chapter_news",
      slideType: "STATIC",
      templateKey: "title_only",
      isEnabled: true,
    },
  ];
  // Each row produces one rendered slide.
  const counts = {
    slide_04_president_announcement_1: 1,
    "slide_04_president_announcement_1__clone_1777890502950": 1,
    slide_05_chapter_news: 1,
  };

  const result = computeSlideNumberingPure(defs, counts);

  assert.deepEqual(result["slide_04_president_announcement_1"], { start: 1, end: 1 });
  assert.deepEqual(
    result["slide_04_president_announcement_1__clone_1777890502950"],
    { start: 2, end: 2 }
  );
  assert.deepEqual(result["slide_05_chapter_news"], { start: 3, end: 3 });
});

test("a disabled clone gets the sentinel range and does not steal a position", () => {
  const defs = [
    {
      slideKey: "slide_04_president_announcement_1",
      slideType: "DESIGNATION",
      templateKey: "sponsor_card",
      isEnabled: true,
    },
    {
      slideKey: "slide_04_president_announcement_1__clone_disabled",
      slideType: "DESIGNATION",
      templateKey: "sponsor_card",
      isEnabled: false,
    },
    {
      slideKey: "slide_05_chapter_news",
      slideType: "STATIC",
      templateKey: "title_only",
      isEnabled: true,
    },
  ];
  const counts = {
    slide_04_president_announcement_1: 1,
    "slide_04_president_announcement_1__clone_disabled": 1,
    slide_05_chapter_news: 1,
  };

  const result = computeSlideNumberingPure(defs, counts);
  assert.deepEqual(result["slide_04_president_announcement_1"], { start: 1, end: 1 });
  assert.deepEqual(
    result["slide_04_president_announcement_1__clone_disabled"],
    { start: 0, end: 0 }
  );
  // Sibling immediately after disabled clone keeps its sequential position
  assert.deepEqual(result["slide_05_chapter_news"], { start: 2, end: 2 });
});
