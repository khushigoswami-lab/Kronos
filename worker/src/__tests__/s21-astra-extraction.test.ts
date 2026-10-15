// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Page } from "playwright";
vi.mock("../config", () => ({ config: {} }));
vi.mock("../utils/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
import * as download from "../browser/report-download";
const binding = { generation: "synthetic-current-go", chapterName: "Fixture Chapter", dateFrom: "01/01/2000", dateTo: "15/10/2026" };
function html(total: number, chapter = "Fixture Chapter", to = binding.dateTo) {
  return `<table id="parameter_table"><tr><td>Chapter:</td><td>${chapter}</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>${to}</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>${total}</td></tr></table>`;
}
function pageWithFrames(entries: { html: string; stale?: boolean }[]) {
  const frames = entries.map(entry => ({
    waitForSelector: async () => ({}),
    evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => {
      const saved = document.documentElement.innerHTML;
      const attr = document.documentElement.getAttribute("data-s21-before-generation");
      document.documentElement.removeAttribute("data-s21-before-generation");
      document.body.innerHTML = entry.html;
      if (entry.stale) document.documentElement.setAttribute("data-s21-before-generation", binding.generation);
      try { return fn(arg); }
      finally {
        document.documentElement.innerHTML = saved;
        document.documentElement.removeAttribute("data-s21-before-generation");
        if (attr) document.documentElement.setAttribute("data-s21-before-generation", attr);
      }
    },
  }));
  return { locator: () => ({ all: async () => frames.map(frame => ({ elementHandle: async () => ({ contentFrame: async () => frame }) })) }),
    evaluate: async () => [],
  } as unknown as Page;
}
const extract = download.extractSponsorReportHtml as unknown as (page: Page, intended: typeof binding) => Promise<string>;
describe("S21 Astra intended fresh extraction", () => {
  it("rejects two same-chapter fresh Sponsor frames instead of returning the first", async () => {
    await expect(extract(pageWithFrames([{ html: html(1) }, { html: html(9) }]), binding)).rejects.toThrow(/ambiguous/i);
  });
  it("ignores an old mounted sponsor document and selects only the fresh verified result", async () => {
    const result = await extract(pageWithFrames([{ html: html(1), stale: true }, { html: html(9) }]), binding);
    expect(result).toContain('<td>9</td>');
    expect(result).not.toContain('<td>1</td>');
  });
  it.each([html(9, "Other Chapter"), html(9, "Fixture Chapter", "14/10/2026")])("rejects parameters outside this Go action", async candidate => {
    await expect(extract(pageWithFrames([{ html: candidate }]), binding)).rejects.toThrow();
  });
  it("keeps a wrong-report candidate diagnostic-only on rejection", async () => {
    const wrong = '<table id="__bookmark_1"><tr><th>Visitor Name</th><th>Visit Date</th></tr><tr><td>Fake Visitor</td><td>15/10/2026</td></tr></table>';
    try { await extract(pageWithFrames([{ html: wrong }]), binding); throw new Error("Expected rejection"); }
    catch (error) {
      expect(error).toHaveProperty("diagnosticHtml");
      expect((error as { diagnosticHtml: string }).diagnosticHtml).toBe(new DOMParser().parseFromString(wrong, "text/html").documentElement.outerHTML);
      expect(error).not.toHaveProperty("htmlContent");
    }
  });
  it("rejects an unchanged old result even when it has the expected dates and chapter", async () => {
    await expect(extract(pageWithFrames([{ html: html(99), stale: true }]), binding)).rejects.toThrow();
  });
  it("also retains a rejected reused document diagnostically when Go did not produce a fresh result", async () => {
    const wrong = '<table id="__bookmark_1"><tr><th>Visitor Name</th><th>Visit Date</th></tr></table>';
    await expect(extract(pageWithFrames([{ html: wrong, stale: true }]), binding)).rejects.toMatchObject({ diagnosticHtml: expect.stringContaining("Visitor Name") });
  });
});
