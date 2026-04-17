import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_CATALOG, SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

test("slide_65b_member_i_haves is removed from catalog", () => {
  assert.equal(SLIDE_SPEC_MAP.has("slide_65b_member_i_haves"), false);
});

test("slide_21b_5_consecutive_months is RULES_BASED", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_21b_5_consecutive_months");
  assert.ok(spec, "slide_21b must exist in catalog");
  assert.equal(spec.type, "RULES_BASED");
});

test("slide_66_referrals_testimonials is RULES_BASED with templateKey 'referrals_testimonials'", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_66_referrals_testimonials");
  assert.ok(spec);
  assert.equal(spec.type, "RULES_BASED");
  assert.equal(spec.templateKey, "referrals_testimonials");
});

test("all weekly-stat RULES_BASED slides still present", () => {
  for (const id of [
    "slide_46_weekly_presentation",
    "slide_58_referral_last_month",
    "slide_83_121_this_week",
    "slide_84_referrals_this_week",
    "slide_85_tyfcb_this_week",
    "slide_86_visitors_this_week",
  ]) {
    const spec = SLIDE_SPEC_MAP.get(id);
    assert.ok(spec, `${id} missing from catalog`);
    assert.equal(spec.type, "RULES_BASED", `${id} should be RULES_BASED`);
  }
});

test("no slide has duplicate id", () => {
  const ids = SLIDE_CATALOG.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});
