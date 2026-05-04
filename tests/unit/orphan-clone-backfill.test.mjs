// N7 — backfill RoleSlideMapping for pre-existing orphan clones.
//
// The migration is raw SQL (chapter-scoped, idempotent). The load-bearing
// transform is the parent-slideKey regex:
//
//     regexp_replace(orphan."slideKey", '__clone_[0-9]+$', '')
//
// which strips the trailing `__clone_<digits>` suffix the slide-clone API
// appends. We can't easily exercise raw SQL in unit tests, but we CAN
// verify the equivalent JS regex against the real production-orphan
// slideKeys to prove the derivation is correct. If this test ever fails,
// the SQL migration's regexp_replace will silently produce wrong parent
// keys and create RoleSlideMapping rows pointing at non-existent parents
// (or skip orphans entirely).
//
// The 6 orphan slideKeys below are the actual values queried from Kronos
// prod 2026-05-07 (see migration file header).

import { test } from "node:test";
import assert from "node:assert/strict";

const PARENT_KEY_REGEX = /__clone_\d+$/;

function deriveParentSlideKey(slideKey) {
  return slideKey.replace(PARENT_KEY_REGEX, "");
}

const realProdCases = [
  {
    orphan: "slide_04_president_announcement_1__clone_1777890502950",
    parent: "slide_04_president_announcement_1",
  },
  {
    orphan: "slide_10_president_announcement_2__clone_1777888670974",
    parent: "slide_10_president_announcement_2",
  },
  {
    orphan: "slide_16_president_announcement_3__clone_1776689977365",
    parent: "slide_16_president_announcement_3",
  },
  {
    orphan: "slide_68_president_announcement_11__clone_1777382210677",
    parent: "slide_68_president_announcement_11",
  },
  {
    orphan: "slide_75_president_announcement_12__clone_1777383240693",
    parent: "slide_75_president_announcement_12",
  },
  {
    orphan: "slide_75_president_announcement_12__clone_1777383238662",
    parent: "slide_75_president_announcement_12",
  },
];

test("N7 — strips clone suffix from each real prod orphan slideKey", () => {
  for (const { orphan, parent } of realProdCases) {
    assert.equal(
      deriveParentSlideKey(orphan),
      parent,
      `expected ${orphan} → ${parent}`,
    );
  }
});

test("N7 — is a no-op on non-clone slideKeys (parent itself)", () => {
  assert.equal(
    deriveParentSlideKey("slide_04_president_announcement_1"),
    "slide_04_president_announcement_1",
  );
});

test("N7 — does not strip suffixes that don't match the pattern", () => {
  // No trailing digits → don't strip.
  assert.equal(deriveParentSlideKey("slide_xyz__clone_abc"), "slide_xyz__clone_abc");
  // Multiple body underscores shouldn't trip the regex.
  assert.equal(deriveParentSlideKey("slide_x__y__z__clone_42"), "slide_x__y__z");
});

test("N7 — only strips ONE __clone_<digits> suffix, not nested ones", () => {
  // If a clone is itself cloned (theoretical orphan-of-orphan), strip
  // only the outer suffix. The JOIN then looks up the intermediate key
  // as parent — which is correct: that's the SlideDefinition the user
  // chose to clone.
  assert.equal(
    deriveParentSlideKey("slide_x__clone_999__clone_111"),
    "slide_x__clone_999",
  );
});
