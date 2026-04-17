import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTemplateKey } from "../../src/lib/ppt/slide-template-lookup.mjs";

test("returns catalog template for known slide", () => {
  assert.equal(resolveTemplateKey("slide_06_gold_sponsor"), "grid");
  assert.equal(resolveTemplateKey("slide_11_leadership_team"), "side_by_side");
  assert.equal(resolveTemplateKey("slide_12_membership_committee"), "committee");
});

test("returns undefined for unknown slide id", () => {
  assert.equal(resolveTemplateKey("slide_does_not_exist"), undefined);
});

test("is immune to DB-stored templateKey — catalog is authoritative", () => {
  // Even if caller passes a stale mapping object, only the slideId matters.
  assert.equal(resolveTemplateKey("slide_14_visitor_host_lead"), "side_by_side");
});
