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

test("birthday slide is hidden when it has no people and kept when it has some", () => {
  const BIRTHDAYS = "slide_03a_birthdays";
  assert.equal(shouldSuppressEmptyDiamondClubSlide(BIRTHDAYS, undefined), true);
  assert.equal(shouldSuppressEmptyDiamondClubSlide(BIRTHDAYS, { title: "Birthday Announcement" }), true);
  assert.equal(shouldSuppressEmptyDiamondClubSlide(BIRTHDAYS, { people: [] }), true);
  assert.equal(shouldSuppressEmptyDiamondClubSlide(BIRTHDAYS, { people: [{ name: "A" }] }), false);
  assert.equal(applyDiamondClubPayloadVisibility(BIRTHDAYS, true, {}), false);
  assert.equal(applyDiamondClubPayloadVisibility(BIRTHDAYS, true, { people: [{ name: "A" }] }), true);
  assert.equal(applyDiamondClubPayloadVisibility(BIRTHDAYS, false, { people: [{ name: "A" }] }), false);
});
