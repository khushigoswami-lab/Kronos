import assert from "node:assert/strict";
import test from "node:test";

import {
  buildChampionPagePlan,
  CHAMPION_PAGE_CAP_EXCEEDED,
  countChampionPages,
  formatChampionMonth,
} from "../../src/lib/ppt/champion-pages.mjs";

function member(id, name, value, overrides = {}) {
  return {
    id,
    name,
    photo: `/uploads/${id}.jpg`,
    company: `${name} Co`,
    category: "Services",
    value,
    ...overrides,
  };
}

function tiedGroup(category, count, value = 10, prefix = category.replaceAll(" ", "-")) {
  return {
    category,
    members: Array.from({ length: count }, (_, index) =>
      member(`${prefix}-${String(index + 1).padStart(2, "0")}`, `${category} ${String(index + 1).padStart(2, "0")}`, value),
    ),
  };
}

test("B09-T01 retains each tied PALMS winner as a structured card and omits lower scorers", () => {
  const plan = buildChampionPagePlan({
    palmsGroups: [{
      category: "Most Referrals",
      members: [
        member("a", "Asha Patel", 12),
        member("b", "Bharat Shah", 12),
        member("c", "Chitra Rao", 11),
      ],
    }],
    maxPerSlide: 6,
    month: "2026-09",
  });

  assert.equal(plan.source, "PALMS");
  assert.equal(plan.pages.length, 1);
  assert.deepEqual(plan.pages[0].members.map((winner) => winner.id), ["a", "b"]);
  assert.deepEqual(plan.pages[0].members.map((winner) => winner.name), ["Asha Patel", "Bharat Shah"]);
  assert.ok(plan.pages[0].members.every((winner) => winner.photo));
  assert.ok(plan.pages[0].members.every((winner) => winner.company));
  assert.ok(plan.pages[0].members.every((winner) => winner.category));
});

test("B09-T02 paginates one category at a time for 1, 2, 6, 7, and 13 tied winners", () => {
  for (const [winnerCount, expectedPages] of [[1, 1], [2, 1], [6, 1], [7, 2], [13, 3]]) {
    const plan = buildChampionPagePlan({
      palmsGroups: [tiedGroup("Most Referrals", winnerCount)],
      maxPerSlide: 6,
      month: "2026-09",
    });

    assert.equal(plan.pages.length, expectedPages, `${winnerCount} winners`);
    assert.deepEqual(plan.pages.map((page) => page.members.length), winnerCount === 13 ? [6, 6, 1] : winnerCount === 7 ? [6, 1] : [winnerCount]);
    assert.ok(plan.pages.every((page) => page.category === "Most Referrals"));
  }

  const twoCategories = buildChampionPagePlan({
    palmsGroups: [
      tiedGroup("Most Visitors", 7),
      tiedGroup("Most Referrals", 7),
    ],
    maxPerSlide: 6,
    month: "2026-09",
  });

  assert.equal(twoCategories.pages.length, 4);
  assert.deepEqual(
    twoCategories.pages.map((page) => [page.category, page.members.length]),
    [
      ["Most Referrals", 6],
      ["Most Referrals", 1],
      ["Most Visitors", 6],
      ["Most Visitors", 1],
    ],
  );
});

test("B09-T03 retains a missing photo, long name, and company on the winner card", () => {
  const longName = "A very long champion name that still belongs on the recognition slide";
  const plan = buildChampionPagePlan({
    palmsGroups: [{
      category: "Most TYFCB",
      members: [member("long", longName, 90, { photo: "", company: "Long Company Name Private Limited" })],
    }],
    month: "2026-09",
  });

  assert.deepEqual(plan.pages[0].members[0], member("long", longName, 90, {
    photo: "",
    company: "Long Company Name Private Limited",
  }));
});

test("B09-T04 gives valid positive PALMS groups precedence and falls back only when every PALMS metric is zero", () => {
  const fallback = [member("fallback", "Designation Winner", 0)];
  const palms = buildChampionPagePlan({
    palmsGroups: [
      tiedGroup("Most Visitors", 1, 3),
      tiedGroup("Most Referrals", 1, 0),
    ],
    designationMembers: fallback,
    month: "2026-09",
  });
  assert.equal(palms.source, "PALMS");
  assert.deepEqual(palms.pages.map((page) => page.category), ["Most Visitors"]);
  assert.equal(palms.pages[0].members[0].id, "Most-Visitors-01");

  const designation = buildChampionPagePlan({
    palmsGroups: [tiedGroup("Most Referrals", 1, 0)],
    designationMembers: fallback,
    month: "2026-09",
  });
  assert.equal(designation.source, "DESIGNATION");
  assert.deepEqual(designation.pages[0].members.map((winner) => winner.id), ["fallback"]);
});

test("B09-T05 clamps capacity to one through six and warns without truncating when an advisory cap is exceeded", () => {
  const winners = tiedGroup("Most Referrals", 7);

  assert.equal(buildChampionPagePlan({ palmsGroups: [winners], maxPerSlide: 0 }).capacity, 1);
  assert.equal(buildChampionPagePlan({ palmsGroups: [winners], maxPerSlide: 99 }).capacity, 6);

  const plan = buildChampionPagePlan({
    palmsGroups: [winners],
    maxPerSlide: 6,
    advisoryPageCap: 1,
    slideKey: "slide_37_champions",
    month: "2026-09",
  });
  assert.equal(plan.pages.length, 2);
  assert.deepEqual(plan.pages.flatMap((page) => page.members.map((winner) => winner.id)), winners.members.map((winner) => winner.id));
  assert.deepEqual(plan.warnings, [{
    code: CHAMPION_PAGE_CAP_EXCEEDED,
    slideKey: "slide_37_champions",
    configuredCap: 1,
    requiredPages: 2,
  }]);
});

test("counts category pages with the same ordered capacity rules without allocating winner cards", () => {
  assert.equal(
    countChampionPages({
      categoryWinnerCounts: {
        "Most Referrals": 7,
        "Most 1-2-1s": 2,
        "Most Visitors": 0,
        "Most TYFCB": 13,
      },
      maxPerSlide: 6,
    }),
    6,
  );
  assert.equal(
    countChampionPages({
      categoryWinnerCounts: { "Most Referrals": 7 },
      maxPerSlide: 0,
    }),
    7,
  );
});

test("R4-T01 formatChampionMonth turns a YYYY-MM key into month words", () => {
  assert.equal(formatChampionMonth("2026-09"), "September 2026");
  assert.equal(formatChampionMonth("2026-01"), "January 2026");
  assert.equal(formatChampionMonth("2025-12"), "December 2025");
  assert.equal(formatChampionMonth(" 2026-10 "), "October 2026");
});

test("R4-T02 formatChampionMonth leaves non-month input readable and never throws", () => {
  assert.equal(formatChampionMonth(""), "");
  assert.equal(formatChampionMonth(undefined), "");
  assert.equal(formatChampionMonth("2026-13"), "2026-13");
  assert.equal(formatChampionMonth("September 2026"), "September 2026");
});

test("R4-T03 champion pages carry the month in words, keeping the raw key", () => {
  const plan = buildChampionPagePlan({
    palmsGroups: [tiedGroup("Most Referrals", 1)],
    maxPerSlide: 6,
    month: "2026-09",
  });
  assert.equal(plan.pages[0].month, "2026-09");
  assert.equal(plan.pages[0].monthLabel, "September 2026");
  assert.equal(plan.pages[0].categoryHeading, "Most Referrals — September 2026");
  assert.ok(!plan.pages[0].categoryHeading.includes("2026-09"));
});

test("R4-T04 a plan without a month has no label and a bare category heading", () => {
  const plan = buildChampionPagePlan({ palmsGroups: [tiedGroup("Most Referrals", 1)], maxPerSlide: 6 });
  assert.equal(plan.pages[0].monthLabel, "");
  assert.equal(plan.pages[0].categoryHeading, "Most Referrals");
});
