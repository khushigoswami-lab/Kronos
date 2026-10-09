import assert from "node:assert/strict";
import test from "node:test";

import {
  buildChampionPagePlan,
  CHAMPION_PAGE_CAP_EXCEEDED,
  CHAMPION_PALMS_MAX_PER_PAGE,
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

test("B09-T02 paginates one category at a time evenly at most eight per slide (1, 2, 6, 8, 9, 13 and 17 tied winners)", () => {
  const cases = [
    [1, [1]], [2, [2]], [6, [6]], [7, [7]], [8, [8]], [9, [5, 4]], [13, [7, 6]], [17, [6, 6, 5]], [18, [6, 6, 6]],
  ];
  for (const [winnerCount, expectedSizes] of cases) {
    const plan = buildChampionPagePlan({
      palmsGroups: [tiedGroup("Most Referrals", winnerCount)],
      month: "2026-09",
    });

    assert.deepEqual(plan.pages.map((page) => page.members.length), expectedSizes, `${winnerCount} winners`);
    assert.ok(plan.pages.every((page) => page.category === "Most Referrals"));
  }

  const twoCategories = buildChampionPagePlan({
    palmsGroups: [
      tiedGroup("Most Visitors", 9),
      tiedGroup("Most Referrals", 7),
    ],
    month: "2026-09",
  });

  assert.equal(twoCategories.pages.length, 3);
  assert.deepEqual(
    twoCategories.pages.map((page) => [page.category, page.members.length]),
    [
      ["Most Referrals", 7],
      ["Most Visitors", 5],
      ["Most Visitors", 4],
    ],
  );
});

test("L08 September's nine-way Most Visitors tie becomes 5 + 4 on two slides, never 8 + 1", () => {
  const group = tiedGroup("Most Visitors", 9, 4);
  const plan = buildChampionPagePlan({ palmsGroups: [group], month: "2026-09" });
  assert.deepEqual(plan.pages.map((page) => page.members.length), [5, 4]);
  assert.deepEqual(
    plan.pages.flatMap((page) => page.members.map((winner) => winner.id)),
    group.members.map((winner) => winner.id),
  );
  assert.deepEqual(plan.pages.map((page) => page.key), ["slide_37_champions", "slide_37_champions__2"]);
});

test("L08: parity test 0 to 30 items with max 8", () => {
  for (let count = 0; count <= 30; count++) {
    const plan = buildChampionPagePlan({
      palmsGroups: count > 0 ? [tiedGroup("Most Referrals", count)] : [],
      month: "2026-09",
    });
    if (count === 0) {
      assert.equal(plan.pages[0].members.length, 0);
    } else {
      const sizes = plan.pages.map((p) => p.members.length);
      assert.equal(sizes.reduce((a, b) => a + b, 0), count, `sum for ${count}`);
      assert.ok(sizes.every((s) => s <= 8), `all <= 8 for ${count}`);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `even spread for ${count}`);
      assert.equal(sizes.length, Math.ceil(count / 8), `page count for ${count}`);
    }
  }
  // 18 gives [6, 6, 6]
  const plan18 = buildChampionPagePlan({
    palmsGroups: [tiedGroup("Most Referrals", 18)],
    month: "2026-09",
  });
  assert.deepEqual(plan18.pages.map((p) => p.members.length), [6, 6, 6]);

  // 9 gives [5, 4]
  const plan9 = buildChampionPagePlan({
    palmsGroups: [tiedGroup("Most Referrals", 9)],
    month: "2026-09",
  });
  assert.deepEqual(plan9.pages.map((p) => p.members.length), [5, 4]);
});

test("R5-T02 PALMS champions ignore the role's per-slide size and page cap (no cap warning)", () => {
  const winners = tiedGroup("Most Referrals", 9);
  const plan = buildChampionPagePlan({
    palmsGroups: [winners],
    maxPerSlide: 2,
    advisoryPageCap: 1,
    month: "2026-09",
  });
  assert.equal(plan.source, "PALMS");
  assert.equal(plan.capacity, CHAMPION_PALMS_MAX_PER_PAGE);
  assert.deepEqual(plan.pages.map((page) => page.members.length), [5, 4]);
  assert.deepEqual(plan.warnings, []);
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

test("B09-T05 assignment-based (DESIGNATION) champions keep the role capacity and the advisory page cap", () => {
  const fallback = tiedGroup("Champions of the Month", 7, 0).members;

  assert.equal(buildChampionPagePlan({ designationMembers: fallback, maxPerSlide: 0 }).capacity, 1);
  assert.equal(buildChampionPagePlan({ designationMembers: fallback, maxPerSlide: 99 }).capacity, 6);

  const plan = buildChampionPagePlan({
    designationMembers: fallback,
    maxPerSlide: 6,
    advisoryPageCap: 1,
    slideKey: "slide_37_champions",
    month: "2026-09",
  });
  assert.equal(plan.source, "DESIGNATION");
  assert.equal(plan.pages.length, 2);
  assert.deepEqual(plan.pages.flatMap((page) => page.members.map((winner) => winner.id)), fallback.map((winner) => winner.id));
  assert.deepEqual(plan.warnings, [{
    code: CHAMPION_PAGE_CAP_EXCEEDED,
    slideKey: "slide_37_champions",
    configuredCap: 1,
    requiredPages: 2,
  }]);
});

test("counts category pages with the same fixed eight-per-slide rule without allocating winner cards", () => {
  assert.equal(
    countChampionPages({
      categoryWinnerCounts: {
        "Most Referrals": 7,
        "Most 1-2-1s": 2,
        "Most Visitors": 9,
        "Most TYFCB": 13,
      },
    }),
    1 + 1 + 2 + 2,
  );
  // A role's per-slide size is not an input any more.
  assert.equal(
    countChampionPages({ categoryWinnerCounts: { "Most Referrals": 7 }, maxPerSlide: 1 }),
    1,
  );
  assert.equal(countChampionPages({ categoryWinnerCounts: { "Most Referrals": 8 } }), 1);
  assert.equal(countChampionPages({ categoryWinnerCounts: { "Most Referrals": 0 } }), 0);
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
