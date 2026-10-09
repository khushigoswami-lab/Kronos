import { describe, expect, it } from "vitest";
import { AVAILABLE_PAGES, ROLE_PAGE_PRESETS } from "@/components/roles/role-page-options";
import { normalizeAllowedPages } from "../allowed-pages";

describe("normalizeAllowedPages", () => {
  it("leaves canonical leading-slash paths untouched", () => {
    expect(normalizeAllowedPages(["/showrunner", "/seating"])).toEqual(["/showrunner", "/seating"]);
  });

  it("is a no-op for every page and preset the Roles UI can write", () => {
    const uiValues = [...AVAILABLE_PAGES.map((p) => p.path), ...Object.values(ROLE_PAGE_PRESETS).flat()];
    expect(normalizeAllowedPages(uiValues)).toEqual([...new Set(uiValues)]);
  });

  it("maps AVAILABLE_PAGES ids to their paths", () => {
    expect(normalizeAllowedPages(["showrunner", "president-dashboard", "slide-manager"])).toEqual([
      "/showrunner",
      "/president-dashboard",
      "/slide-manager",
    ]);
  });

  it("maps every AVAILABLE_PAGES id to its path", () => {
    for (const page of AVAILABLE_PAGES) {
      expect(normalizeAllowedPages([page.id])).toEqual([page.path]);
    }
  });

  it("adds a missing leading slash to values that are not known ids", () => {
    expect(normalizeAllowedPages(["post-meeting", "ppt-builder"])).toEqual(["/post-meeting", "/ppt-builder"]);
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeAllowedPages(["  /showrunner ", "\tseating\n"])).toEqual(["/showrunner", "/seating"]);
  });

  it("drops trailing slashes but keeps the root path", () => {
    expect(normalizeAllowedPages(["/showrunner/", "/seating//", "/"])).toEqual(["/showrunner", "/seating", "/"]);
  });

  it("drops empty and whitespace-only entries", () => {
    expect(normalizeAllowedPages(["", "   ", "/members"])).toEqual(["/members"]);
  });

  it("dedupes after normalization, preserving first-seen order", () => {
    expect(normalizeAllowedPages(["/seating", "showrunner", "/showrunner/", "seating", " /showrunner"])).toEqual([
      "/seating",
      "/showrunner",
    ]);
  });

  it("keeps unknown paths (sub-paths and non-listed pages are legitimate) instead of rejecting them", () => {
    expect(normalizeAllowedPages(["/post-meeting", "/reports/summary"])).toEqual(["/post-meeting", "/reports/summary"]);
  });

  it("does not mutate its input and handles an empty list", () => {
    const input = ["showrunner"];
    normalizeAllowedPages(input);
    expect(input).toEqual(["showrunner"]);
    expect(normalizeAllowedPages([])).toEqual([]);
  });
});
