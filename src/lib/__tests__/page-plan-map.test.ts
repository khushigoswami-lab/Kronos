import { describe, it, expect } from "vitest";
import { isPathOff, planForPath } from "@/lib/plans";
import {
  buildDefaultPagePlanMap,
  mergePagePlanMap,
  PAGE_OFF,
} from "@/lib/page-plan-map";

describe("page-plan-map", () => {
  it("defaults match current PLAN_PAGES ownership", () => {
    const map = buildDefaultPagePlanMap();
    expect(map["/traffic-lights"]).toBe("traffic-lights");
    expect(map["/slide-manager"]).toBe("ppt");
    expect(map["/members"]).toBeNull();
    expect(map["/attendance"]).toBe(PAGE_OFF);
    expect(map["/roles"]).toBe(PAGE_OFF);
  });

  it("legacy Core for attendance/roles becomes Off so trial stays six pages", () => {
    const map = mergePagePlanMap({ "/attendance": null, "/roles": null });
    expect(map["/attendance"]).toBe(PAGE_OFF);
    expect(map["/roles"]).toBe(PAGE_OFF);
  });

  it("Super Admin can map attendance to traffic-lights", () => {
    const map = mergePagePlanMap({ "/attendance": "traffic-lights" });
    expect(map["/attendance"]).toBe("traffic-lights");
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

  it("off hides the page from every view", () => {
    const map = mergePagePlanMap({ "/seating": PAGE_OFF });
    expect(map["/seating"]).toBe(PAGE_OFF);
    expect(isPathOff("/seating", map)).toBe(true);
    expect(isPathOff("/acme/seating", map)).toBe(true);
    expect(planForPath("/seating", map)).toBeNull();
    expect(isPathOff("/members", map)).toBe(false);
  });
});
