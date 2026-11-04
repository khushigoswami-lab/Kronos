import { describe, expect, it } from "vitest";
import { ROLE_DEFAULTS_CSV_HEADERS, buildRoleDefaultsCsv, roleDefaultsCsvFileName, roleDefaultsCsvRows, type RoleDefaultsExportSource } from "../role-defaults-export";

const snapshot: RoleDefaultsExportSource = {
  versionNumber: 3,
  blueprints: [{ slideKey: "custom_award", name: "Annual Award", type: "DESIGNATION", displayOrder: 1, config: {} }],
  templates: [
    {
      slug: "treasurer", name: "Treasurer", displayOrder: 2, isEnabled: false, allowMultiple: true, frequency: "MONTHLY",
      displayMode: "COMPANY_ONLY", maxPerSlide: 4, maxSlidePages: 2,
      mappings: [
        { slideKey: "custom_award", displayOrder: 2, displayMode: "BLANK", templateKey: "multi_person" },
        { slideKey: "slide_06_gold_sponsor", displayOrder: 1, displayMode: "COMPANY_INFO", templateKey: "sponsor_card" },
      ],
    },
    {
      slug: "president", name: "=HYPERLINK(\"http://evil.example\")", displayOrder: 1, isEnabled: true, allowMultiple: false, frequency: "TENURE",
      displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "custom_unknown", displayOrder: 1, displayMode: "MEMBER_NAME", templateKey: "single_person" }],
    },
    {
      slug: "report", name: "Report", displayOrder: 3, isEnabled: true, allowMultiple: false, frequency: "WEEKLY",
      displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "slide_70_st_report_2", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "title_only" }],
    },
  ],
};

describe("D3-DEFAULTS exports version, policies and blueprint labels without holders", () => {
  it("has one row per role, in display order, each carrying the published version number", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[0]).toEqual([...ROLE_DEFAULTS_CSV_HEADERS]);
    expect(rows.slice(1).map((row) => [row[0], row[2]])).toEqual([["3", "president"], ["3", "treasurer"], ["3", "report"]]);
  });

  it("writes policy fields in readable form and a blank page limit as Default", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[2]).toEqual([
      "3", "Treasurer", "treasurer", "No", "Monthly", "Company only", "Yes", "4", "2", "2",
      "Gold Sponsor - Sponsor card - Company (+ category on single cards); Annual Award - Group grid - Blank",
    ]);
    expect(rows[1][8]).toBe("Default");
  });

  it("labels a blueprint slide by its name, a catalog slide by its catalog label, and an unknown slide by its key", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[2][10]).toContain("Annual Award - Group grid - Blank");
    expect(rows[2][10]).toContain("Gold Sponsor - Sponsor card - ");
    expect(rows[1][10]).toBe("custom_unknown - Single member card - Name only");
    expect(rows[3][10]).toBe("ST Announcement — Fees & Renewals - Report Title (Existing) - Assignment title");
  });

  it("has no member or holder column and guards a hostile role name", () => {
    expect(ROLE_DEFAULTS_CSV_HEADERS.some((header) => /member name|holder name|email|phone/i.test(header))).toBe(false);
    const line = buildRoleDefaultsCsv(snapshot).split("\r\n")[1];
    expect(line.startsWith("3,\"'=HYPERLINK(\"\"http://evil.example\"\")\",president,Yes,Tenure,")).toBe(true);
  });

  it("starts with the BOM and ends every line with CRLF", () => {
    const csv = buildRoleDefaultsCsv(snapshot);
    expect(csv.startsWith("\u{FEFF}Version,Role,Role Key,")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(5);
  });

  it("names the file from the version number and the UTC date", () => {
    const at = new Date(86_399_999); // last millisecond of epoch day 0: the UTC stamp is still that day
    expect(roleDefaultsCsvFileName(3, at)).toBe("role-defaults-v3-1970-01-01.csv");
    expect(roleDefaultsCsvFileName(Number.NaN, at)).toBe("role-defaults-v0-1970-01-01.csv");
  });
});
