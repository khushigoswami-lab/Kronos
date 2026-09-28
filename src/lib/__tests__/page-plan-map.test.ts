import { describe, it, expect } from "vitest";
import { planForPath } from "@/lib/plans";
import {
  buildDefaultPagePlanMap,
  mergePagePlanMap,
} from "@/lib/page-plan-map";

describe("page-plan-map", () => {
  it("defaults match current PLAN_PAGES ownership", () => {
    const map = buildDefaultPagePlanMap();
    expect(map["/traffic-lights"]).toBe("traffic-lights");
    expect(map["/slide-manager"]).toBe("ppt");
    expect(map["/members"]).toBeNull();
  });

  it("planForPath uses overrides over defaults", () => {
    const map = mergePagePlanMap({ "/members": "ppt" });
    expect(planForPath("/members", map)).toBe("ppt");
    expect(planForPath("/alpha/members", map)).toBe("ppt");
    expect(planForPath("/traffic-lights", map)).toBe("traffic-lights");
  });

  it("setting a plan page to null makes it core", () => {
    const map = mergePagePlanMap({ "/slide-manager": null });
    expect(planForPath("/slide-manager", map)).toBeNull();
  });
});
