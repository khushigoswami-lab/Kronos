// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildChampionPagePlan } from "../champion-pages.mjs";

describe("04B champion page titles and order", () => {
  it("puts TYFCB first and visitors last with the exact monthless title on every visitor page", () => {
    const plan = buildChampionPagePlan({ month: "2026-09", palmsGroups: [
      { category: "Most Visitors", members: Array.from({ length: 9 }, (_, index) => ({ id: `v-${index}`, name: `Test ${index}`, value: 3 })) },
      { category: "Most 1-2-1s", members: [{ id: "o", name: "Test One", value: 7 }] },
      { category: "Most Referrals", members: [{ id: "r", name: "Test Referral", value: 9 }] },
      { category: "Most TYFCB", members: [{ id: "t", name: "Test TYFCB", value: 100 }] },
    ] });
    expect(plan.pages.map(page => page.category)).toEqual(["Most TYFCB", "Most Referrals", "Most 1-2-1s", "Most Visitors", "Most Visitors"]);
    expect(plan.pages.map(page => page.title)).toEqual(["Most TYFCB - September 2026", "Most Referrals - September 2026",
      "Most 1-2-1s - September 2026", "For Adding Value To The Chapter", "For Adding Value To The Chapter"]);
    expect(plan.pages.slice(3).map(page => page.members.length)).toEqual([5, 4]);
    expect(plan.pages.slice(3).map(page => page.categoryHeading)).toEqual(["For Adding Value To The Chapter", "For Adding Value To The Chapter"]);
  });

  it("keeps designation-role fallback names, photos, capacity, month and advisory cap when all metrics are zero", () => {
    const plan = buildChampionPagePlan({ month: "2026-09", maxPerSlide: 2, advisoryPageCap: 1,
      palmsGroups: [{ category: "Most Visitors", members: [{ id: "zero", name: "Zero", value: 0 }] }],
      designationMembers: [{ id: "z", name: "Zulu", photo: "/uploads/z.png" },
        { id: "d", name: "Dr. Test", photo: "" }, { id: "a", name: "alpha", photo: "/uploads/a.png" }],
    });
    expect(plan.source).toBe("DESIGNATION");
    expect(plan.pages.map(page => page.title)).toEqual(["Champions of the Month - September 2026", "Champions of the Month - September 2026"]);
    expect(plan.pages.flatMap(page => page.members)).toEqual([{ id: "a", name: "alpha", photo: "/uploads/a.png" },
      { id: "d", name: "Dr. Test", photo: "" }, { id: "z", name: "Zulu", photo: "/uploads/z.png" }]);
    expect(plan.warnings).toEqual([{ code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "slide_37_champions", configuredCap: 1, requiredPages: 2 }]);
  });
});
