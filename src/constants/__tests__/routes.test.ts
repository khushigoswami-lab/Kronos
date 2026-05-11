import { describe, expect, it } from "vitest";

import { DASHBOARD_NAV } from "../routes";

/**
 * R13 MR-D — `/summary` is intentionally trimmed from the sidebar.
 * The route + page remain accessible via direct URL, but the nav entry
 * must NOT reappear. Adding a sidebar entry for `/summary` here would
 * regress R13.
 */
describe("DASHBOARD_NAV (R13 MR-D)", () => {
  it("does not surface /summary in the sidebar", () => {
    const summaryEntry = DASHBOARD_NAV.find((item) => item.href === "/summary");
    expect(summaryEntry).toBeUndefined();
  });

  it("does not contain a Summary-titled entry", () => {
    const titles = DASHBOARD_NAV.map((item) => item.title);
    expect(titles).not.toContain("Summary");
  });

  it("still exposes the other primary nav entries (sanity)", () => {
    const hrefs = DASHBOARD_NAV.map((item) => item.href);
    // These are the entries that must remain after trimming /summary.
    // If any of these disappear, the trim went too far.
    expect(hrefs).toContain("/traffic-lights");
    expect(hrefs).toContain("/evolution");
    expect(hrefs).toContain("/scoring-system");
    expect(hrefs).toContain("/members");
    expect(hrefs).toContain("/slide-manager");
    expect(hrefs).toContain("/settings");
  });
});
