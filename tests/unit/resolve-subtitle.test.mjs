import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSubtitle } from "../../src/lib/ppt/types.ts";

/**
 * Build a minimal MemberForSlide fixture. All fields optional — the test
 * overrides just the ones that matter for each assertion.
 */
function makeMember(overrides = {}) {
  const profileOverrides = overrides.profile;
  // If profile is explicitly set to null, respect that.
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

test("COMPANY_INFO returns company only (drops category)", () => {
  const member = makeMember({
    profile: { companyName: "Acme Inc", presentingCategory: "Construction" },
  });
  assert.equal(resolveSubtitle(member, "President", "COMPANY_INFO"), "Acme Inc");
});

test("COMPANY_INFO falls back to Member.company when profile.companyName is blank", () => {
  const member = makeMember({
    company: "Backup Co",
    profile: { companyName: null, presentingCategory: "Construction" },
  });
  assert.equal(resolveSubtitle(member, "President", "COMPANY_INFO"), "Backup Co");
});

test("COMPANY_INFO falls back to category when both company fields blank", () => {
  const member = makeMember({
    company: "",
    profile: { companyName: null, presentingCategory: "Retail" },
  });
  assert.equal(resolveSubtitle(member, "President", "COMPANY_INFO"), "Retail");
});

test("COMPANY_INFO returns empty string when nothing available", () => {
  const member = makeMember({
    company: "",
    profile: { companyName: null, presentingCategory: null, bniCategory: null },
  });
  assert.equal(resolveSubtitle(member, "President", "COMPANY_INFO"), "");
});

test("ROLE_TITLE with blank sub-role title returns empty string (C5: no role-name fallback)", () => {
  const member = makeMember({
    profile: { companyName: "Acme Inc", presentingCategory: "Construction" },
  });
  assert.equal(resolveSubtitle(member, "Membership Committee", "ROLE_TITLE"), "");
});

test("ROLE_TITLE with non-empty sub-role title returns the sub-role title (C5)", () => {
  const member = makeMember({ subRoleTitle: "Go Green Coordinator" });
  assert.equal(
    resolveSubtitle(member, "Membership Committee", "ROLE_TITLE"),
    "Go Green Coordinator",
  );
});

test("MEMBER_NAME returns first + last name", () => {
  const member = makeMember({ firstName: "Jane", lastName: "Doe" });
  assert.equal(resolveSubtitle(member, "President", "MEMBER_NAME"), "Jane Doe");
});
