import { describe, expect, it } from "vitest";

import { DASHBOARD_NAV, ADMIN_NAV } from "../routes";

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

/**
 * Post-R13 cleanup: /ppt-builder is super-admin-only (deprecated — generate
 * moved to /slide-manager, CSV import moved to /seating). It stays
 * accessible via direct URL for super admins.
 */
describe("DASHBOARD_NAV super-admin-only entries", () => {
  it("/ppt-builder is gated superAdminOnly", () => {
    const entry = DASHBOARD_NAV.find((item) => item.href === "/ppt-builder");
    expect(entry).toBeDefined();
    expect(entry?.superAdminOnly).toBe(true);
  });

  it("chapter-admin-facing entries remain ungated", () => {
    const expectChapterAdmin = (href: string) => {
      const e = DASHBOARD_NAV.find((i) => i.href === href);
      expect(e).toBeDefined();
      expect(e?.superAdminOnly).not.toBe(true);
    };
    expectChapterAdmin("/seating");
    expectChapterAdmin("/slide-manager");
    expectChapterAdmin("/assignments");
    expectChapterAdmin("/members");
  });
});

/**
 * Chapter branding (MR-C): /layouts opens to chapter admins on the `ppt`
 * plan so they can design + publish their own slide chrome (background,
 * logo, colors) via "Apply to all slides" — no more superAdminOnly gate.
 * The pre-existing requiredPlan: "ppt" filter is untouched.
 */
describe("DASHBOARD_NAV /layouts (chapter branding MR-C)", () => {
  it("is no longer gated superAdminOnly", () => {
    const entry = DASHBOARD_NAV.find((item) => item.href === "/layouts");
    expect(entry).toBeDefined();
    expect(entry?.superAdminOnly).not.toBe(true);
  });

  it("still requires the ppt plan", () => {
    const entry = DASHBOARD_NAV.find((item) => item.href === "/layouts");
    expect(entry?.requiredPlan).toBe("ppt");
  });
});

/**
 * Phase 1 foundation shell: existing meeting modules surfaced in the sidebar.
 */
describe("DASHBOARD_NAV Phase 1 meeting modules", () => {
  it("includes Attendance without a plan gate", () => {
    const entry = DASHBOARD_NAV.find((item) => item.href === "/attendance");
    expect(entry).toBeDefined();
    expect(entry?.title).toBe("Attendance");
    expect(entry?.requiredPlan).toBeUndefined();
  });

  it.each([
    ["/president-dashboard", "President", "ppt"],
    ["/showrunner", "Showrunner", "ppt"],
  ] as const)("gates %s (%s) behind the ppt plan", (href, title, plan) => {
    const entry = DASHBOARD_NAV.find((item) => item.href === href);
    expect(entry).toBeDefined();
    expect(entry?.title).toBe(title);
    expect(entry?.requiredPlan).toBe(plan);
  });

  it("does not surface /post-meeting in nav", () => {
    expect(DASHBOARD_NAV.find((item) => item.href === "/post-meeting")).toBeUndefined();
    expect(DASHBOARD_NAV.map((item) => item.title)).not.toContain("Post-meeting");
  });

  it("does not surface /performance-reports in nav", () => {
    expect(DASHBOARD_NAV.find((item) => item.href === "/performance-reports")).toBeUndefined();
    expect(DASHBOARD_NAV.map((item) => item.title)).not.toContain("Performance reports");
  });

  it("retains the integrated Showrunner slide-rules dashboard entry", () => {
    expect(DASHBOARD_NAV.find((item) => item.href === "/slide-rules")).toMatchObject({ title: "Slide Rules", requiredPlan: "ppt", requiredDesignations: ["showrunner"] });
  });

  it("does not duplicate the integrated slide-rules entry in admin nav", () => {
    expect(ADMIN_NAV.find((item) => item.href === "/slide-rules")).toBeUndefined();
  });
  it("keeps Billing an operator recovery entry independent of purchasable keys", () => {
    const billing = DASHBOARD_NAV.find(item => item.href === "/billing");
    expect(billing).toMatchObject({ operatorOnly: true, billingRecovery: true });
    expect(billing?.requiredPlan).toBeUndefined();
  });
});
