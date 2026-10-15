import { describe, expect, it } from "vitest";
import { parseHtmlSponsorReport } from "../html-parser";
import { isCompleteLifetimeSponsorHtml } from "../retained-lifetime-sponsorships";
const now = new Date("2026-10-15T12:00:00Z");
function report(extra = "", date = "01/10/2026", detail = true) {
  return `<table id="parameter_table"><tr><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table>
    <table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr>${extra}
    <tr id="__TOC_1"><td>Fake Visible</td><td>1</td></tr>
    ${detail ? `<tr><td></td><td></td><td></td><td>Fake Recipient</td><td>Fake Region</td><td>Fake Chapter</td><td>${date}</td></tr>` : `<tr><td>${date}</td></tr>`}</table>`;
}
describe("S21 Astra canonical report authority", () => {
  it.each(['other-report', '__bookmark_2', ''])('rejects competing structural Sponsor tables with ID %s even when a bookmark exists', id => {
    const second = report().replace('id="__bookmark_1"', id ? `id="${id}"` : '').replace('<td>1</td>', '<td>9</td>');
    expect(parseHtmlSponsorReport(report() + second).success).toBe(false);
  });
  it.each([
    (body: string) => `<style>#__bookmark_1 { display:none }</style>${body}`,
    (body: string) => `<style>.hidden { display:none }</style><div class="hidden">${body}</div>`,
    (body: string) => `<link rel="stylesheet" href="/unresolved.css">${body}`,
  ])('never grants authority by discarding unresolved stylesheet visibility', wrap => {
    const source = wrap(report());
    expect(parseHtmlSponsorReport(source).success).toBe(false);
    expect(isCompleteLifetimeSponsorHtml(source, '2026-10', now)).toBe(false);
  });
  it("ignores commented and hidden groups in both aggregates and completeness", () => {
    for (const extra of ['<!-- <tr id="__TOC_99"><td>Fake Target</td><td>0</td></tr> -->', '<tr hidden id="__TOC_99"><td>Fake Target</td><td>0</td></tr>']) {
      const html = report(extra);
      expect(parseHtmlSponsorReport(html).data?.aggregatedByMember.map(x => x.sponsorName)).toEqual(["Fake Visible"]);
      expect(isCompleteLifetimeSponsorHtml(html, "2026-10", now)).toBe(true);
    }
  });
  it.each(["99/99/9999", "31/02/2026", "29/02/2025"])("rejects %s as completeness evidence", date => {
    expect(isCompleteLifetimeSponsorHtml(report("", date), "2026-10", now)).toBe(false);
  });
  it("requires actual named detail records, not any row containing a date", () => {
    expect(isCompleteLifetimeSponsorHtml(report("", "01/10/2026", false), "2026-10", now)).toBe(false);
  });
  it("preserves same-total duplicate labels as ambiguous too", () => {
    const html = report('<tr id="__TOC_2"><td>Fake Visible</td><td>1</td></tr>');
    const parsed = parseHtmlSponsorReport(html);
    expect(parsed.success).toBe(false);
    expect(parsed.warnings).toContain("Ambiguous sponsor total: Fake Visible");
  });
  it("rejects competing report tables instead of picking the first", () => {
    expect(parseHtmlSponsorReport(report() + report()).success).toBe(false);
  });
  it("does not borrow a valid date from a different detail column", () => {
    const html = report().replace('<td>Fake Region</td>', '<td>01/10/2026</td>').replace('<td>01/10/2026</td></tr></table>', '<td>invalid</td></tr></table>');
    expect(isCompleteLifetimeSponsorHtml(html, "2026-10", now)).toBe(false);
  });
  it.each(["01/01/1999", "16/10/2026"])("cannot authorize details outside the lifetime range: %s", date => {
    expect(isCompleteLifetimeSponsorHtml(report("", date), "2026-10", now)).toBe(false);
  });
  it("does not treat arbitrary TOC rows in an unrelated report as sponsor values", () => {
    expect(parseHtmlSponsorReport('<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><th>Other Entity</th><th>Count</th></tr><tr id="__TOC_1"><td>Fake Target</td><td>0</td></tr></table>').success).toBe(false);
  });
});
