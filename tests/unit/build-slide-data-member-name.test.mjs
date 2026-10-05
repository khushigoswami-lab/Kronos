// tests/unit/build-slide-data-member-name.test.mjs
//
// Bug A regression: buildSlideData for single_person + side_by_side must
// suppress company + category in the payload when displayMode === MEMBER_NAME.
// Without this, Python's top_weighted check (ppt-service/templates_person.py
// line 138) fires whenever either field is non-empty and renders the 4-row
// layout (Title / Name / Category / Company) instead of the bottom-weighted
// Name + Photo layout the user wants.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlideData } from "../../src/lib/ppt/types.ts";

const m = {
  id: "m1", firstName: "Gaurang", lastName: "Shah",
  company: "Beyond Karat", category: "Diamonds",
  profile: { companyName: null, presentingCategory: null, bniCategory: null,
             memberPhotoUrl: null, photoCropX: null, photoCropY: null, photoCropZoom: null },
};

test("single_person with MEMBER_NAME suppresses company + category", () => {
  const data = buildSlideData("single_person", [m], "President", "MEMBER_NAME");
  assert.equal(data.company, "", "company must be empty in MEMBER_NAME mode");
  assert.equal(data.category, "", "category must be empty in MEMBER_NAME mode");
  assert.equal(data.subtitle, "", "subtitle must be empty in MEMBER_NAME mode");
  assert.equal(data.name, "Gaurang Shah");
  assert.equal(data.role, "");
});

test("single_person with COMPANY_INFO still passes company + category", () => {
  const data = buildSlideData("single_person", [m], "President", "COMPANY_INFO");
  assert.equal(data.company, "Beyond Karat");
  assert.equal(data.category, "Diamonds");
});

test("single_person with ROLE_TITLE suppresses business details and preserves intentional blank role", () => {
  const data = buildSlideData("single_person", [m], "President", "ROLE_TITLE");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
  assert.equal(data.role, "");
});

test("single_person with ROLE_TITLE shows the configured assignment subtitle", () => {
  const data = buildSlideData("single_person", [{ ...m, subRoleTitle: "President" }], "Leadership Team", "ROLE_TITLE");
  assert.equal(data.name, "Gaurang Shah");
  assert.equal(data.role, "President");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
});

test("side_by_side with MEMBER_NAME suppresses company + category", () => {
  const data = buildSlideData("side_by_side", [m], "President", "MEMBER_NAME");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
  assert.equal(data.subtitle, "");
});
