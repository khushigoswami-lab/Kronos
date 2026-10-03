import { describe, expect, it } from "vitest";
import { DASHBOARD_NAV, ADMIN_NAV } from "@/constants/routes";
import { ROLE_PAGE_PRESETS } from "@/components/roles/role-page-options";

describe("Showrunner role preset", () => {
  it("grants the required PPT work pages without billing, role administration, or profile review", () => {
    expect(ROLE_PAGE_PRESETS.showrunner).toEqual([
      "/showrunner",
      "/slide-manager",
      "/seating",
      "/layouts",
      "/slide-rules",
    ]);
    expect(ROLE_PAGE_PRESETS.showrunner).not.toContain("/billing");
    expect(ROLE_PAGE_PRESETS.showrunner).not.toContain("/roles");
    expect(ROLE_PAGE_PRESETS.showrunner).not.toContain("/profile-reviews");
  });

  it("places Slide Rules in the chapter navigation with the Showrunner designation requirement", () => {
    expect(DASHBOARD_NAV.find((item) => item.href === "/slide-rules")).toMatchObject({
      requiredPlan: "ppt",
      requiredDesignations: ["showrunner"],
    });
    expect(ADMIN_NAV.some((item) => item.href === "/slide-rules")).toBe(false);
  });
});
