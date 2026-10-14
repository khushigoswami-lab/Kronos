import { describe, expect, it } from "vitest";
import { chooseChapterLanding, chapterRedirectPath } from "../chapter-landing";

const kronos = { id: "k", slug: "kronos", name: "Kronos", status: "ACTIVE" };
const alpha = { id: "a", slug: "alpha", name: "Alpha", status: "ACTIVE" };

describe("active chapter landing", () => {
  it("retains the last active chapter ahead of the alphabetical fallback", () => {
    expect(chooseChapterLanding(kronos, alpha)).toEqual(kronos);
  });
  it("uses the first active chapter when the last chapter is retired", () => {
    expect(chooseChapterLanding({ ...kronos, status: "INACTIVE" }, alpha)).toEqual(alpha);
  });
  it("uses the first active chapter when there is no last chapter", () => {
    expect(chooseChapterLanding(null, alpha)).toEqual(alpha);
  });
  it("returns a usable empty selection when no active chapter exists", () => {
    expect(chooseChapterLanding({ ...kronos, status: "INACTIVE" }, null)).toBeNull();
  });
});

describe("retired dashboard URL replacement", () => {
  it.each([
    ["/test-kronos/traffic-lights", "test-kronos", "period=2026-10", "/kronos/traffic-lights?period=2026-10"],
    ["/kronos1/members", "kronos1", "search=A%26B&page=2", "/kronos/members?search=A%26B&page=2"],
    ["/test-kronos/members/abc", "test-kronos", "", "/kronos/members/abc"],
  ])("preserves the suffix and query of %s", (pathname, source, query, expected) => {
    expect(chapterRedirectPath(pathname, source, "kronos", query)).toBe(expected);
  });
  it.each(["//evil.example", "/elsewhere/members", "/test-kronos2/members", "/test-kronos/../admin", "/test-kronos/%2e%2e/admin"]) (
    "rejects unsafe or mismatched path %s", (pathname) => {
      expect(chapterRedirectPath(pathname, "test-kronos", "kronos", "")).toBeNull();
    },
  );
  it.each([
    "/test-kronos/members%2f..%2f..%2fadmin",
    "/test-kronos/%2e%2e%2fadmin",
    "/test-kronos/%252e%252e/admin",
    "/test-kronos/%252fadmin",
    "/test-kronos/members/%5c..%5cadmin",
    "/test-kronos/members/%00",
    "/test-kronos/members/%0a",
    "/test-kronos/members/%7f",
    "/test-kronos/members/%ZZ",
  ])("rejects encoded separators, controls and malformed segments in %s", (pathname) => {
    expect(chapterRedirectPath(pathname, "test-kronos", "kronos", "")).toBeNull();
  });
  it("preserves safe encoded member names and query values", () => {
    expect(chapterRedirectPath("/test-kronos/members/Jane%20Doe", "test-kronos", "kronos", "next=%2F%2Fexample.invalid"))
      .toBe("/kronos/members/Jane%20Doe?next=%2F%2Fexample.invalid");
  });
  it.each(["//evil.example", "../admin", "kronos?next=bad", "kronos%2fadmin"]) (
    "rejects unsafe canonical slug %s", (slug) => {
      expect(chapterRedirectPath("/test-kronos/members", "test-kronos", slug, "")).toBeNull();
    },
  );
});
