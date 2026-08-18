import { describe, it, expect } from "vitest";
import { MEMBER_BANDS, memberBandUpperBound } from "./signup";

describe("MEMBER_BANDS", () => {
  it("defines 13 bands from under-30 through 151-200", () => {
    expect(MEMBER_BANDS.map((b) => b.id)).toEqual([
      "under-30",
      "30-50",
      "51-60",
      "61-70",
      "71-80",
      "81-90",
      "91-100",
      "101-110",
      "111-120",
      "121-130",
      "131-140",
      "141-150",
      "151-200",
    ]);
  });

  it("sets seat ceilings from 30 up through 200", () => {
    expect(MEMBER_BANDS.map((b) => b.upperBound)).toEqual([
      30, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 200,
    ]);
  });

  it("labels use an en dash and match the id range", () => {
    expect(MEMBER_BANDS[0].label).toBe("Under 30 members");
    expect(MEMBER_BANDS[1].label).toBe("30–50 members");
    expect(MEMBER_BANDS[2].label).toBe("51–60 members");
    expect(MEMBER_BANDS[12].label).toBe("151–200 members");
  });

  it("memberBandUpperBound resolves a known id", () => {
    expect(memberBandUpperBound("under-30")).toBe(30);
    expect(memberBandUpperBound("30-50")).toBe(50);
    expect(memberBandUpperBound("61-70")).toBe(70);
  });

  it("memberBandUpperBound throws for the old, now-removed id", () => {
    expect(() => memberBandUpperBound("50-60")).toThrow(/Unknown member band/);
  });
});
