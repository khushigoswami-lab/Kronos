// tests/unit/sponsor-card-buildSlideData.test.mjs
//
// C22+C23+C24 (2026-05-05) — buildSlideData for templateKey="sponsor_card".
//
// Expected output shape: { name, photo, subtitle } — NOTE: `title` is
// intentionally OMITTED so Python's per-slide default-fill (in app.py)
// injects `meeting_config.py`'s `title.default` (e.g. "President
// Announcement #N", "Title Sponsor"). Including title here would block
// that injection and pin slides to the role name (regression fix N1
// 2026-05-04).
//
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
  assert.ok(!("title" in data), "title key must be OMITTED (so Python default-fill injects meeting_config title)");
});

test("buildSlideData sponsor_card omits `title` for every displayMode (regression N1 2026-05-04)", () => {
  // Including `title` in the returned object would shadow the Python
  // default-fill in app.py, which is what injects "President Announcement #N",
  // "Title Sponsor", "Networking Education", etc. Verify omission across modes.
  const m = makeMember({ profile: { companyName: "Acme Co" } });
  for (const mode of ["COMPANY_INFO", "ROLE_TITLE", "MEMBER_NAME", "COMPANY_ONLY"]) {
    const data = buildSlideData("sponsor_card", [m], "President", mode);
    assert.ok(!("title" in data), `displayMode=${mode}: title key must be OMITTED`);
    assert.ok("name" in data, `displayMode=${mode}: name key must be present`);
    assert.ok("photo" in data, `displayMode=${mode}: photo key must be present`);
    assert.ok("subtitle" in data, `displayMode=${mode}: subtitle key must be present`);
  }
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
