import { test } from "node:test";
import assert from "node:assert/strict";
import { canRoleLinkToSlide } from "../../src/lib/ppt/designation-slide-validation.mjs";

test("accepts DESIGNATION slide", () => {
  assert.equal(canRoleLinkToSlide({ slideType: "DESIGNATION" }).ok, true);
});
test("rejects DATA_DRIVEN slide", () => {
  const r = canRoleLinkToSlide({ slideType: "DATA_DRIVEN" });
  assert.equal(r.ok, false);
  assert.match(r.reason, /DESIGNATION/);
});
test("rejects RULES_BASED slide", () => {
  const r = canRoleLinkToSlide({ slideType: "RULES_BASED" });
  assert.equal(r.ok, false);
});
test("rejects STATIC slide", () => {
  const r = canRoleLinkToSlide({ slideType: "STATIC" });
  assert.equal(r.ok, false);
});
test("rejects unknown / undefined slideType", () => {
  const r = canRoleLinkToSlide({ slideType: undefined });
  assert.equal(r.ok, false);
});
