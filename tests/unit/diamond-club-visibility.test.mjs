import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyDiamondClubPayloadVisibility,
  shouldSuppressEmptyDiamondClubSlide,
} from "../../src/lib/ppt/diamond-club-visibility.mjs";

const TRIPLE = "slide_20a_triple_diamond_club";
const FOUR = "slide_20b_four_diamonds_club";

for (const slideKey of [TRIPLE, FOUR]) {
  test(`${slideKey} suppresses every empty or malformed final payload`, () => {
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, undefined), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, null), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, "invalid"), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { title: "Diamond" }), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { people: "invalid" }), true);
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, { people: [] }), true);
  });

  test(`${slideKey} keeps a non-empty manual people payload`, () => {
    assert.equal(
      shouldSuppressEmptyDiamondClubSlide(slideKey, { people: [{ name: "Manual member" }] }),
      false,
    );
  });
}

test("empty payloads for every non-target slide remain untouched", () => {
  for (const slideKey of [
    "slide_18_silver_club",
    "slide_20_double_diamond_club",
    "slide_21b_5_consecutive_months",
    "slide_01_welcome",
  ]) {
    assert.equal(shouldSuppressEmptyDiamondClubSlide(slideKey, {}), false);
  }
});

test("auto-deck enabled state uses the final people payload without affecting other rules", () => {
  assert.equal(
    applyDiamondClubPayloadVisibility(TRIPLE, true, { title: "Triple Diamond Club" }),
    false,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility(FOUR, true, { people: [{ name: "Manual member" }] }),
    true,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility("slide_21b_5_consecutive_months", true, {}),
    true,
  );
  assert.equal(
    applyDiamondClubPayloadVisibility(FOUR, false, { people: [{ name: "Manual member" }] }),
    false,
  );
});
