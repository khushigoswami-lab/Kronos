import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { load } from "cheerio";
import { parseHtmlSponsorReport } from "../html-parser";

const html = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/browser-reference.html"), "utf8");
// Full 537-row DOM visibility validation exceeds Vitest's 5s default in CI.
const FULL_REFERENCE_DOM_TIMEOUT_MS = 30_000;

describe("S2.1 anonymized owner browser reference", () => {
  it("recognizes 148 unambiguous sponsors and preserves all 537 detail rows", () => {
    const parsed = parseHtmlSponsorReport(html);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.aggregatedByMember).toHaveLength(148);
    expect(parsed.data?.records).toHaveLength(537);
  }, FULL_REFERENCE_DOM_TIMEOUT_MS);

  it("reads each sponsor's displayed Total Members Sponsored rather than counting detail rows", () => {
    // Independent DOM read of the displayed second physical cell. The parser
    // expands colspan positions; this physical-cell oracle is independent.
    const $ = load(html);
    const rows = $("tr[id^='__TOC_']").toArray().map((row) => {
      const cells = $(row).children("td");
      return { sponsorName: cells.eq(0).text().replace(/\u00a0/g, " ").trim(), totalSponsored: Number(cells.eq(1).text().trim()) };
    });
    // The supplied report has 150 groups and 149 distinct sponsor labels.
    // Conflicting repeated labels have no authoritative total; exclude them explicitly.
    const conflicting = new Set(rows.filter((row) => rows.some((other) => other.sponsorName === row.sponsorName && other.totalSponsored !== row.totalSponsored)).map((row) => row.sponsorName));
    const displayed = [...new Map(rows.filter((row) => !conflicting.has(row.sponsorName)).map((row) => [row.sponsorName, row])).values()];
    expect(rows).toHaveLength(150);
    expect(displayed).toHaveLength(148);
    expect(conflicting).toEqual(new Set(["Person0442 Example"]));
    expect(displayed[0]).toEqual({ sponsorName: "Person0002 Example", totalSponsored: 2 });
    const parsed = parseHtmlSponsorReport(html);
    expect(parsed.data?.aggregatedByMember.map(({ sponsorName, totalSponsored }) => ({ sponsorName, totalSponsored }))).toEqual(displayed);
  }, FULL_REFERENCE_DOM_TIMEOUT_MS);

  it("contains only fake free-text values and retains TOC and colspan structure", () => {
    const $ = load(html);
    // One displayed sponsor label occurs in two different groups.
    expect($("tr[id^='__TOC_']")).toHaveLength(150);
    expect($("td[colspan='2']").length).toBeGreaterThan(149);
    expect($("script, style, [href], [src], [onclick]")).toHaveLength(0);
    const labels = new Set(["Sponsor Name", "Total Members Sponsored", "Sort First", "Sort Last", "Sponsored Member", "Sponsored Region", "Sponsored Chapter", "Application Date", "Chapter:", "From:", "To:", "Country:", "Region:", "SPONSOR REPORT", "Sponsor Report", "First Name", "Last Name"]);
    for (const value of $("*").contents().toArray().filter((node) => node.type === "text").map((node) => $(node).text().trim())) {
      if (/[A-Za-z\u0080-\uffff]/.test(value)) {
        expect(labels.has(value) || /^Person\d{4} Example(?:\s+Person\d{4} Example)*$/.test(value)).toBe(true);
      }
    }
  });
});

it("rejects the actual staging visitor table even when the worker labels it SPONSOR REPORT", () => {
  const failed = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/failed-staging.html"), "utf8");
  expect(failed).toContain("Visitor Name");
  expect(parseHtmlSponsorReport(failed)).toMatchObject({ success: false, error: "No recognized sponsor groups in the report" });
});

it("excludes conflicting duplicate sponsor totals and reports the ambiguous exact name", () => {
  const parsed = parseHtmlSponsorReport('<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Ambiguous</td><td>1</td></tr><tr id="__TOC_2"><td>Fake Ambiguous</td><td>2</td></tr><tr id="__TOC_3"><td>Fake Certain</td><td>120</td></tr></table>');
  expect(parsed.success).toBe(true);
  expect(parsed.data?.aggregatedByMember).toEqual([{ sponsorName: "Fake Certain", totalSponsored: 120, sponsorshipsInPeriod: 120 }]);
  expect(parsed.warnings).toContain("Ambiguous sponsor total: Fake Ambiguous");
});
it.each(["-1", "4.5", "unknown", ""])("rejects invalid displayed sponsor total %s without treating it as zero", (value) => {
  const parsed = parseHtmlSponsorReport(`<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr id="__TOC_1"><td>Fake Sponsor</td><td>${value}</td></tr></table>`);
  expect(parsed.success).toBe(false);
});

it("the staging fixture preserves visitor structure and replaces private text and contact numbers", () => {
  const fixture = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/failed-staging.html"), "utf8");
  const $ = load(fixture);
  expect($("tr[id^='__TOC_']")).toHaveLength(0);
  expect($("table[id='__bookmark_1'] tr")).toHaveLength(545);
  expect($("script, style, [href], [src], [onclick]")).toHaveLength(0);
  const headers = new Set(["Title", "Visitor Name", "Company Name", "Phone", "Email", "Profession", "Specialty", "Visit Date", "Meeting Format", "Invited By:", "Product/Service Description", "Type", "Sort First", "Sort Last", "Chapter:", "From:", "To:", "Country:", "Region:"]);
  for (const node of $("*").contents().toArray().filter((node) => node.type === "text")) {
    const value = $(node).text().trim();
    if (/[A-Za-z\u0080-\uffff]/.test(value)) expect(headers.has(value) || /^Person\d{4} Example(?:\s+Person\d{4} Example)*$/.test(value)).toBe(true);
    if (/^\d{7,}$/.test(value)) expect(value).toBe("0000000000");
  }
});
