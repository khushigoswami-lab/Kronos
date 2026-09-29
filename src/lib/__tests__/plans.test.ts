import { describe, it, expect } from "vitest";
import { planForPath, CORE_PAGES, PLAN_PAGES } from "../plans";

describe("planForPath", () => {
  it.each([
    ["/traffic-lights", "traffic-lights"],
    ["/traffic-lights/history", "traffic-lights"],
    ["/scoring-system", "traffic-lights"],
    ["/slide-manager", "ppt"],
    ["/slide-manager/edit", "ppt"],
    ["/layouts", "ppt"],
    ["/assignments", "ppt"],
    ["/seating", "ppt"],
    ["/reports", "reports"],
    ["/president-dashboard", "ppt"],
    ["/showrunner", "ppt"],
    ["/post-meeting", "reports"],
  ])("%s requires the %s plan", (path, expected) => {
    expect(planForPath(path)).toBe(expected);
  });

  it.each([
    ["/profile-reviews", "ppt"],
    ["/slide-rules", "ppt"],
  ])("%s requires the %s plan", (path, expected) => {
    expect(planForPath(path)).toBe(expected);
  });

  it.each(CORE_PAGES)("%s is core — requires no plan", (path) => {
    expect(planForPath(path)).toBeNull();
  });

  it("returns null for an unrelated path", () => {
    expect(planForPath("/login")).toBeNull();
  });

  it("does not match a page whose name merely shares a prefix", () => {
    // "/seatingx" should NOT be treated as "/seating"
    expect(planForPath("/seatingx")).toBeNull();
  });

  it("PLAN_PAGES has no overlap with CORE_PAGES", () => {
    const allPlanPages = Object.values(PLAN_PAGES).flat();
    for (const page of CORE_PAGES) {
      expect(allPlanPages).not.toContain(page);
    }
  });
});
