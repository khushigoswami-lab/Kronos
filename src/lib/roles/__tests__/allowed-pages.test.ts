import { describe, expect, it } from "vitest";
import { AVAILABLE_PAGES, ROLE_PAGE_PRESETS } from "@/components/roles/role-page-options";
import { normalizeAllowedPages } from "../allowed-pages";

describe("normalizeAllowedPages", () => {
  it("normalizes registered IDs, slashless paths and trailing slashes in first-seen order", () => {
    const input = [" seating/ ", "showrunner", "/showrunner/", "president-dashboard", "slide-manager", "post-meeting", "ppt-builder"];
    expect(normalizeAllowedPages(input)).toEqual(["/seating", "/showrunner", "/president-dashboard", "/slide-manager", "/post-meeting", "/ppt-builder"]);
    expect(input[0]).toBe(" seating/ ");
  });

  it.each(AVAILABLE_PAGES)("maps registered ID $id to $path without changing UI paths", (page) => {
    expect(normalizeAllowedPages([page.id, page.path])).toEqual([page.path]);
  });

  it("preserves every role preset", () => {
    for (const preset of Object.values(ROLE_PAGE_PRESETS)) expect(normalizeAllowedPages(preset)).toEqual(preset);
  });

  it("preserves safe descendants without granting the parent or another root", () => {
    expect(normalizeAllowedPages(["/reports/summary/", "showrunner/meeting-1", "/settings/payment-gateway", "/reporting/summary"])).toEqual([
      "/reports/summary", "/showrunner/meeting-1", "/settings/payment-gateway",
    ]);
  });

  it.each(["", " ", "/", "/dashboard/members", "unknown-page", "/unknown-page", "/admin", "https://evil.example", "//evil.example", "/showrunner/../members", "/showrunner/./meeting", "/showrunner/%2e%2e", "/showrunner/%252e%252e", "/showrunner\\..\\members", "/showrunner?next=members", "/showrunner#members", "/showrunner//meeting", "/showrunner\u0000"])("drops unsafe or unregistered legacy value %j", (page) => {
    expect(normalizeAllowedPages([page, "showrunner"])).toEqual(["/showrunner"]);
  });

  it("handles an empty list", () => {
    expect(normalizeAllowedPages([])).toEqual([]);
  });
});
