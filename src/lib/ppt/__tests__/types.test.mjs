import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlideData } from "../types.ts";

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

// ── single_person ────────────────────────────────────────────────────

test("buildSlideData single_person ROLE_TITLE keeps assignment and suppresses business captions", () => {
  const m = makeMember({
    firstName: "Jane",
    lastName: "Smith",
    profile: {
      companyName: "Acme Inc",
      presentingCategory: "Construction",
    },
    subRoleTitle: "President",
  });
  const data = buildSlideData("single_person", [m], "Leadership", "ROLE_TITLE");
  assert.equal(data.name, "Jane Smith");
  assert.equal(data.role, "President");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
  // subtitle kept for back-compat
  assert.equal(data.subtitle, "President");
});

test("buildSlideData single_person COMPANY_INFO leaves role empty but keeps subtitle", () => {
  const m = makeMember({
    profile: { companyName: "Acme Inc", presentingCategory: "Construction" },
  });
  const data = buildSlideData("single_person", [m], "President", "COMPANY_INFO");
  assert.equal(data.role, "");
  assert.equal(data.company, "Acme Inc");
  assert.equal(data.category, "Construction");
  assert.equal(data.subtitle, "Acme Inc");
});

test("buildSlideData single_person MEMBER_NAME keeps only name and photo captions", () => {
  const m = makeMember({
    firstName: "John",
    lastName: "Doe",
    profile: { companyName: "Acme", presentingCategory: "Retail" },
  });
  const data = buildSlideData("single_person", [m], "Door Open", "MEMBER_NAME");
  assert.equal(data.role, "");
  assert.equal(data.name, "John Doe");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
});

test("buildSlideData single_person empty list returns empty object", () => {
  const data = buildSlideData("single_person", [], "X", "COMPANY_INFO");
  assert.deepEqual(data, {});
});

test("buildSlideData single_person falls back to Member.company when profile.companyName blank", () => {
  const m = makeMember({
    company: "Fallback Co",
    category: "Fallback Cat",
    profile: { companyName: "", presentingCategory: null, bniCategory: null },
  });
  const data = buildSlideData("single_person", [m], "Role", "COMPANY_INFO");
  assert.equal(data.company, "Fallback Co");
  assert.equal(data.category, "Fallback Cat");
});

// ── side_by_side ─────────────────────────────────────────────────────

test("buildSlideData multi_person preserves atomic card fields alongside legacy role", () => {
  const m = makeMember({
    firstName: "Jane",
    lastName: "Smith",
    company: "Fallback Co",
    category: "Fallback Category",
    subRoleTitle: "Visitor Host",
    profile: {
      companyName: "Acme Inc",
      presentingCategory: "Construction",
    },
  });
  const data = buildSlideData("multi_person", [m], "Membership Committee", "ROLE_TITLE");
  assert.deepEqual(data.people, [{
    name: "Jane Smith",
    assignment: "Visitor Host",
    company: "Acme Inc",
    category: "Construction",
    // Existing multi_person masters still consume this field. Keep it until
    // they are explicitly replaced by a member_card_grid master.
    role: "Visitor Host",
    photo: "",
    photo_crop_x: null,
    photo_crop_y: null,
    photo_crop_zoom: null,
  }]);
});

test("buildSlideData multi_person keeps company/category facts separate in non-role modes", () => {
  const m = makeMember({
    company: "Fallback Co",
    category: "Fallback Category",
    profile: { companyName: "Acme Inc", presentingCategory: "Construction" },
  });
  const data = buildSlideData("multi_person", [m], "Membership Committee", "COMPANY_INFO");
  assert.deepEqual(data.people, [{
    name: "Jane Doe",
    assignment: "",
    company: "Acme Inc",
    category: "Construction",
    role: "Acme Inc",
    photo: "",
    photo_crop_x: null,
    photo_crop_y: null,
    photo_crop_zoom: null,
  }]);
});

test("buildSlideData side_by_side ROLE_TITLE keeps assignment and suppresses business captions", () => {
  const m = makeMember({
    firstName: "Jane",
    lastName: "Smith",
    profile: {
      companyName: "Acme Inc",
      presentingCategory: "Construction",
    },
    subRoleTitle: "VP",
  });
  const data = buildSlideData("side_by_side", [m], "Leadership", "ROLE_TITLE");
  assert.equal(data.name, "Jane Smith");
  assert.equal(data.role, "VP");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
});

test("buildSlideData side_by_side COMPANY_INFO role=''", () => {
  const m = makeMember({ profile: { companyName: "Acme" } });
  const data = buildSlideData("side_by_side", [m], "Role", "COMPANY_INFO");
  assert.equal(data.role, "");
  assert.equal(data.company, "Acme");
});

test("buildSlideData side_by_side MEMBER_NAME role=''", () => {
  const m = makeMember({ profile: { companyName: "Acme" } });
  const data = buildSlideData("side_by_side", [m], "Role", "MEMBER_NAME");
  assert.equal(data.role, "");
});
