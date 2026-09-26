import { describe, expect, it } from "vitest";
import { resolveDashboardPageTitle } from "./dashboard-page-title";

describe("resolveDashboardPageTitle", () => {
  it("puts Traffic Lights Report in the chrome header", () => {
    expect(resolveDashboardPageTitle("/test-kronos/traffic-lights")).toBe(
      "Traffic Lights Report"
    );
  });

  it("falls back to nav titles for other pages", () => {
    expect(resolveDashboardPageTitle("/kronos/members")).toBe("Members");
    expect(resolveDashboardPageTitle("/kronos/evolution")).toBe("Evolution");
  });

  it("returns undefined for empty paths", () => {
    expect(resolveDashboardPageTitle(null)).toBeUndefined();
    expect(resolveDashboardPageTitle("/")).toBeUndefined();
  });
});
