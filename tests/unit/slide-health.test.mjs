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

test("RULES_BASED slide_18_silver_club with 0 silver members → NO_DATA with aggregate note", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_silver_club",
    type: "RULES_BASED",
    rulesBasedCounts: { silverClubMembers: 0, clubTierNote: "lifetimeSponsorships key absent" },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /lifetimeSponsorships key absent/);
});

test("RULES_BASED slide_18_silver_club with silver members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_18_silver_club",
    type: "RULES_BASED",
    rulesBasedCounts: { silverClubMembers: 6, clubTierNote: "" },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_19_vilfredo_club with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_19_vilfredo_club",
    type: "RULES_BASED",
    rulesBasedCounts: { vilfredoClubMembers: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("RULES_BASED slide_19_vilfredo_club with members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_19_vilfredo_club",
    type: "RULES_BASED",
    rulesBasedCounts: { vilfredoClubMembers: 5 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_20_double_diamond_club with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_20_double_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { doubleDiamondClubMembers: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("RULES_BASED slide_20_double_diamond_club with members → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_20_double_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { doubleDiamondClubMembers: 2 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED Silver empty note identifies 4-5", () => {
  const result = computeSlideStatus(slide({
    slideId: "slide_18_silver_club",
    type: "RULES_BASED",
    rulesBasedCounts: { silverClubMembers: 0, clubTierNote: "" },
  }));
  assert.equal(result.status, "NO_DATA");
  assert.match(result.issue, /4-5/);
});

test("RULES_BASED Double Diamond empty note identifies 12-17", () => {
  const result = computeSlideStatus(slide({
    slideId: "slide_20_double_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { doubleDiamondClubMembers: 0, clubTierNote: "" },
  }));
  assert.equal(result.status, "NO_DATA");
  assert.match(result.issue, /12-17/);
});

test("RULES_BASED Triple Diamond reports NO_DATA at zero and OK above zero", () => {
  const empty = computeSlideStatus(slide({
    slideId: "slide_20a_triple_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { tripleDiamondClub: 0, clubTierNote: "" },
  }));
  const populated = computeSlideStatus(slide({
    slideId: "slide_20a_triple_diamond_club",
    type: "RULES_BASED",
    rulesBasedCounts: { tripleDiamondClub: 1, clubTierNote: "" },
  }));
  assert.equal(empty.status, "NO_DATA");
  assert.match(empty.issue, /18-23/);
  assert.equal(populated.status, "OK");
});

test("RULES_BASED Four Diamonds reports NO_DATA at zero and OK above zero", () => {
  const empty = computeSlideStatus(slide({
    slideId: "slide_20b_four_diamonds_club",
    type: "RULES_BASED",
    rulesBasedCounts: { fourDiamondsClub: 0, clubTierNote: "" },
  }));
  const populated = computeSlideStatus(slide({
    slideId: "slide_20b_four_diamonds_club",
    type: "RULES_BASED",
    rulesBasedCounts: { fourDiamondsClub: 1, clubTierNote: "" },
  }));
  assert.equal(empty.status, "NO_DATA");
  assert.match(empty.issue, /24\+/);
  assert.equal(populated.status, "OK");
});

test("RULES_BASED slide_37 champions with all 4 categories zero → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_37_champions", type: "RULES_BASED",
    rulesBasedCounts: {
      championMostReferrals: 0,
      championMost121s: 0,
      championMostVisitors: 0,
      championMostTyfcb: 0,
    },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /PALMS champion data/);
});

test("RULES_BASED slide_37 champions with any category > 0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_37_champions", type: "RULES_BASED",
    rulesBasedCounts: {
      championMostReferrals: 0,
      championMost121s: 2,
      championMostVisitors: 0,
      championMostTyfcb: 0,
    },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_58 palms referrals last month with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_58_referral_last_month", type: "RULES_BASED",
    rulesBasedCounts: { palmsReferralsLastMonth: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /previous calendar month/);
});

test("RULES_BASED slide_58 palms referrals last month with total > 0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_58_referral_last_month", type: "RULES_BASED",
    rulesBasedCounts: { palmsReferralsLastMonth: 42 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_83 1-2-1s this week with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_83_121_this_week", type: "RULES_BASED",
    rulesBasedCounts: { oneToOnesThisWeek: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
  assert.match(r.issue, /SLIPS_AUDIT/);
});

test("RULES_BASED slide_83 1-2-1s this week with total > 0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_83_121_this_week", type: "RULES_BASED",
    rulesBasedCounts: { oneToOnesThisWeek: 7 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_84 referrals this week with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_84_referrals_this_week", type: "RULES_BASED",
    rulesBasedCounts: { referralsThisWeek: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("RULES_BASED slide_84 referrals this week with total > 0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_84_referrals_this_week", type: "RULES_BASED",
    rulesBasedCounts: { referralsThisWeek: 15 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_85 tyfcb this week with 0 → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_85_tyfcb_this_week", type: "RULES_BASED",
    rulesBasedCounts: { tyfcbThisWeek: 0 },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("RULES_BASED slide_85 tyfcb this week with total > 0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_85_tyfcb_this_week", type: "RULES_BASED",
    rulesBasedCounts: { tyfcbThisWeek: 250000 },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_86 visitors this week with no SLIPS data at all → NO_DATA", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_86_visitors_this_week", type: "RULES_BASED",
    rulesBasedCounts: {
      visitorsThisWeek: 0, oneToOnesThisWeek: 0, referralsThisWeek: 0, tyfcbThisWeek: 0,
    },
  }));
  assert.equal(r.status, "NO_DATA");
});

test("RULES_BASED slide_86 visitors=0 but other SLIPS metrics present → OK (slide still emits)", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_86_visitors_this_week", type: "RULES_BASED",
    rulesBasedCounts: {
      visitorsThisWeek: 0, oneToOnesThisWeek: 5, referralsThisWeek: 10, tyfcbThisWeek: 0,
    },
  }));
  assert.equal(r.status, "OK");
});

test("RULES_BASED slide_86 visitors>0 → OK", () => {
  const r = computeSlideStatus(slide({
    slideId: "slide_86_visitors_this_week", type: "RULES_BASED",
    rulesBasedCounts: { visitorsThisWeek: 3 },
  }));
  assert.equal(r.status, "OK");
});

test("unlinked custom STATIC slide reports missing role without changing its type", () => {
  const r = computeSlideStatus(slide({ type: "STATIC", isCustom: true, mappings: [] }));
  assert.equal(r.status, "UNMAPPED");
  assert.match(r.issue, /No role linked/);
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
