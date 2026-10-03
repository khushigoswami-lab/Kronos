import { describe, expect, it } from "vitest";
import { DASHBOARD_NAV } from "@/constants/routes";
import { maySeeDesignationNavItem } from "./Sidebar";

const showrunner = DASHBOARD_NAV.find((item) => item.href === "/showrunner");

if (!showrunner) throw new Error("Showrunner navigation item is required for this test");

describe("Showrunner sidebar visibility", () => {
  it("shows the Showrunner item for an assigned LT member with the matching page preset", () => {
    expect(maySeeDesignationNavItem(showrunner, {
      isLtMember: true,
      isChapterAdmin: false,
      isSuperAdmin: false,
      userDesignations: ["showrunner"],
      allowedPages: ["/showrunner", "/slide-manager"],
    })).toBe(true);
  });

  it("does not let an allowed-page entry alone expose a designation-only page", () => {
    expect(maySeeDesignationNavItem(showrunner, {
      isLtMember: true,
      isChapterAdmin: false,
      isSuperAdmin: false,
      userDesignations: [],
      allowedPages: ["/showrunner"],
    })).toBe(false);
  });

  it("preserves chapter and platform operator visibility", () => {
    expect(maySeeDesignationNavItem(showrunner, {
      isLtMember: false,
      isChapterAdmin: true,
      isSuperAdmin: false,
      userDesignations: [],
      allowedPages: [],
    })).toBe(true);
  });
});
