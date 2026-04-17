import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlideStatus } from "../../src/lib/ppt/slide-health.mjs";

const slide = (overrides = {}) => ({
  slideId: "slide_06_gold_sponsor",
  type: "DESIGNATION",
  mappings: [],
  ...overrides,
});

test("DESIGNATION with 1 mapping and members → OK", () => {
  const r = computeSlideStatus(slide({ mappings: [{ roleId: "r1", roleName: "Gold Sponsor", memberCount: 1 }] }));
  assert.equal(r.status, "OK");
  assert.deepEqual(r.linkedRole, { id: "r1", name: "Gold Sponsor", memberCount: 1 });
});

test("DESIGNATION with 0 mappings → UNMAPPED", () => {
  const r = computeSlideStatus(slide({ mappings: [] }));
  assert.equal(r.status, "UNMAPPED");
  assert.match(r.issue, /No role linked/);
});

test("DESIGNATION with 1 mapping and 0 members → EMPTY_ROLE", () => {
  const r = computeSlideStatus(slide({ mappings: [{ roleId: "r1", roleName: "Gold Sponsor", memberCount: 0 }] }));
  assert.equal(r.status, "EMPTY_ROLE");
  assert.match(r.issue, /0 members/);
});

test("DESIGNATION with 2 mappings → CONFLICT with role names in message", () => {
  const r = computeSlideStatus(slide({
    mappings: [
      { roleId: "r1", roleName: "LVH", memberCount: 1 },
      { roleId: "r2", roleName: "Visitor Host team - Lead", memberCount: 1 },
    ],
  }));
  assert.equal(r.status, "CONFLICT");
  assert.match(r.issue, /LVH/);
  assert.match(r.issue, /Visitor Host team - Lead/);
});

test("DATA_DRIVEN slide with accidental mapping → INVALID_MAPPING", () => {
  const r = computeSlideStatus(slide({
    type: "DATA_DRIVEN",
    mappings: [{ roleId: "r1", roleName: "One Plus", memberCount: 1 }],
  }));
  assert.equal(r.status, "INVALID_MAPPING");
});

test("DATA_DRIVEN with no mappings → OK", () => {
  const r = computeSlideStatus(slide({ type: "DATA_DRIVEN", mappings: [] }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_18 with 0 club members → NO_DATA with specific note", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_club_recognition",
    type: "RULES_BASED",
    rulesBasedCounts: { clubTierMembers: 0, clubTierNote: "lifetimeSponsorships key absent" },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /lifetimeSponsorships key absent/);
});

test("RULES_BASED slide_18 with members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_club_recognition",
    type: "RULES_BASED",
    rulesBasedCounts: { clubTierMembers: 5, clubTierNote: "" },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_37 champions with 0 scores → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_37_champions", type: "RULES_BASED",
    rulesBasedCounts: { champions: 0, clubTierMembers: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("STATIC slide → always OK", () => {
  const r = computeSlideStatus(slide({ type: "STATIC", mappings: [] }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_21 green smiley with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_21_green_smiley", type: "RULES_BASED",
    rulesBasedCounts: { greenSmiley: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /3 prior months/);
});

test("RULES_BASED slide_21b 5 consecutive months with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_21b_5_consecutive_months", type: "RULES_BASED",
    rulesBasedCounts: { fiveConsecutiveGreen: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /5 prior months/);
});

test("RULES_BASED slide_21b 5 consecutive months with members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_21b_5_consecutive_months", type: "RULES_BASED",
    rulesBasedCounts: { fiveConsecutiveGreen: 2 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED unknown slide id → OK (no map entry)", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_99_brand_new", type: "RULES_BASED",
    rulesBasedCounts: {},
  }));
  assert.equal(r.status, "OK");
});
