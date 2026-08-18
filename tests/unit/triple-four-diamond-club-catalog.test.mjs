import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

const EXPECTED = [
  {
    id: "slide_20a_triple_diamond_club",
    label: "Triple Diamond Club Members (18-23 lifetime sponsors)",
  },
  {
    id: "slide_20b_four_diamonds_club",
    label: "Four Diamonds Club Members (24+ lifetime sponsors)",
  },
];

for (const expected of EXPECTED) {
  test(`${expected.id} has the canonical catalog contract`, () => {
    const spec = SLIDE_SPEC_MAP.get(expected.id);
    assert.ok(spec);
    assert.equal(spec.label, expected.label);
    assert.equal(spec.type, "RULES_BASED");
    assert.equal(spec.section, "Clubs & Recognition");
    assert.equal(spec.templateKey, "multi_person");
  });
}

test("catalog order is Double, Triple, Four, Green", () => {
  const ids = SLIDE_CATALOG.map((slide) => slide.id);
  const doubleIndex = ids.indexOf("slide_20_double_diamond_club");
  assert.notEqual(doubleIndex, -1);
  assert.deepEqual(ids.slice(doubleIndex, doubleIndex + 4), [
    "slide_20_double_diamond_club",
    "slide_20a_triple_diamond_club",
    "slide_20b_four_diamonds_club",
    "slide_21_green_smiley",
  ]);
});
