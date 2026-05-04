// tests/unit/sponsor-card-buildSlideData.test.mjs
//
// C22+C23+C24 (2026-05-05) — buildSlideData for templateKey="sponsor_card".
//
// Expected output shape: { title, name, photo, subtitle }
//   - displayMode=COMPANY_INFO  → subtitle = company name
//   - displayMode=ROLE_TITLE    → subtitle = role name (or subRoleTitle if set)
//   - displayMode=MEMBER_NAME   → subtitle = ""
//
// Run with: npm run test:unit

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlideData } from "../../src/lib/ppt/types.ts";

function makeMember(overrides = {}) {
  const profileOverrides = overrides.profile;
  const profile =
    profileOverrides === null
      ? null
      : {
          memberPhotoUrl: null,
          companyLogoUrl: null,
          companyName: null,
          presentingCategory: null,
          bniCategory: null,
          productServiceVideo: null,
          displayFirstName: null,
          displayLastName: null,
          photoCropX: null,
          photoCropY: null,
          photoCropZoom: null,
          ...(profileOverrides ?? {}),
        };
  return {
    firstName: overrides.firstName ?? "Jane",
    lastName: overrides.lastName ?? "Doe",
    company: overrides.company ?? "",
    category: overrides.category ?? "",
    subRoleTitle: overrides.subRoleTitle ?? null,
    profile,
  };
}

// ── COMPANY_INFO → subtitle = company name ───────────────────────────

test("buildSlideData sponsor_card COMPANY_INFO → subtitle = company name", () => {
  const m = makeMember({
    firstName: "Raj",
    lastName: "Shah",
    profile: { companyName: "Shah Industries" },
  });
  const data = buildSlideData("sponsor_card", [m], "Title Sponsor", "COMPANY_INFO");
  assert.equal(data.name, "Raj Shah");
  assert.equal(data.subtitle, "Shah Industries");
  assert.ok("photo" in data, "photo key must be present");
  assert.ok("title" in data, "title key must be present");
});

test("buildSlideData sponsor_card COMPANY_INFO falls back to Member.company when profile.companyName blank", () => {
  const m = makeMember({
    company: "Fallback Co",
    profile: { companyName: "" },
  });
  const data = buildSlideData("sponsor_card", [m], "Title Sponsor", "COMPANY_INFO");
  assert.equal(data.subtitle, "Fallback Co");
});

// ── ROLE_TITLE → subtitle = role name ───────────────────────────────

test("buildSlideData sponsor_card ROLE_TITLE → subtitle = roleName", () => {
  const m = makeMember({ firstName: "Amit", lastName: "Patel" });
  const data = buildSlideData("sponsor_card", [m], "President", "ROLE_TITLE");
  assert.equal(data.name, "Amit Patel");
  assert.equal(data.subtitle, "President");
});

test("buildSlideData sponsor_card ROLE_TITLE with subRoleTitle → subtitle = subRoleTitle", () => {
  const m = makeMember({ subRoleTitle: "VP Membership" });
  const data = buildSlideData("sponsor_card", [m], "Vice President", "ROLE_TITLE");
  assert.equal(data.subtitle, "VP Membership");
});

test("buildSlideData sponsor_card ROLE_TITLE with empty roleName → subtitle = ''", () => {
  const m = makeMember();
  const data = buildSlideData("sponsor_card", [m], "", "ROLE_TITLE");
  assert.equal(data.subtitle, "");
});

// ── MEMBER_NAME → subtitle = "" ──────────────────────────────────────

test("buildSlideData sponsor_card MEMBER_NAME → subtitle = ''", () => {
  const m = makeMember({ profile: { companyName: "Acme" } });
  const data = buildSlideData("sponsor_card", [m], "President", "MEMBER_NAME");
  assert.equal(data.subtitle, "");
});

// ── empty list ───────────────────────────────────────────────────────

test("buildSlideData sponsor_card empty list returns empty object", () => {
  const data = buildSlideData("sponsor_card", [], "President", "ROLE_TITLE");
  assert.deepEqual(data, {});
});
