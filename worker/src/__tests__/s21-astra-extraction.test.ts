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
function pageWithFrames(entries: { html: string; stale?: boolean; containerStyle?: string }[]) {
  const frames = entries.map(entry => ({
    waitForSelector: async () => ({}),
    evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => {
      // Each real frame has its own document and stylesheet/computed-style
      // cache. Reusing one document leaks CSS state between synthetic frames.
      const saved = document;
      const iframe = saved.createElement('iframe');
      saved.body.append(iframe);
      const frameDocument = iframe.contentDocument!;
      frameDocument.body.innerHTML = entry.html;
      vi.stubGlobal('document', frameDocument);
      if (entry.stale) frameDocument.documentElement.setAttribute("data-s21-before-generation", binding.generation);
      try { return fn(arg); }
      finally {
        vi.stubGlobal('document', saved);
        iframe.remove();
      }
    },
  }));
  return { locator: () => ({ all: async () => frames.map((frame,index) => ({
    evaluate: async (fn: (element: Element) => boolean) => {
      const parent = document.createElement('div'), iframe = document.createElement('iframe');
      parent.setAttribute('style', entries[index].containerStyle || ''); parent.append(iframe); document.body.append(parent);
      try {return fn(iframe);} finally {parent.remove();}
    },
    elementHandle: async () => ({ contentFrame: async () => frame }),
  })) }),
    evaluate: async () => [],
  } as unknown as Page;
}
const extract = download.extractSponsorReportHtml as unknown as (page: Page, intended: typeof binding) => Promise<string>;
describe("S21 Astra intended fresh extraction", () => {
  it('rejects a competing legacy Count table before extraction can discard it', async () => {
    const source = html(1) + html(9).match(/<table id="__bookmark_1">[\s\S]*$/)![0]
      .replace('id="__bookmark_1"', 'id="other-sponsor-table"').replace('Total Members Sponsored', 'Count');
    await expect(extract(pageWithFrames([{html:source}]),binding)).rejects.toHaveProperty('diagnosticHtml');
  });
  it.each(['display:none', 'visibility:hidden', 'opacity:0'])('rejects an iframe whose parent is %s even when its own document is visible', async containerStyle => {
    await expect(extract(pageWithFrames([{html:html(1),containerStyle}]),binding)).rejects.toHaveProperty('diagnosticHtml');
  });
  it.each([
    ['FIX3 trimmed ARIA ancestor', (body: string) => `<div aria-hidden=" True ">${body}</div>`],
    ['FIX3 uppercase ARIA ancestor', (body: string) => `<div aria-hidden="TRUE">${body}</div>`],
    ['FIX3 decimal opacity ancestor', (body: string) => `<div style="opacity:0.0">${body}</div>`],
    ['FIX3 important opacity ancestor', (body: string) => `<div style="opacity:0 !important">${body}</div>`],
    ['ancestor display', (body: string) => `<div style="display:none">${body}</div>`],
    ['ancestor visibility', (body: string) => `<div style="visibility:hidden">${body}</div>`],
    ['stylesheet table', (body: string) => `<style>#__bookmark_1 { display:none }</style>${body}`],
    ['stylesheet ancestor', (body: string) => `<style>.concealed { display:none }</style><div class="concealed">${body}</div>`],
    ['stylesheet detail', (body: string) => `<style>#__TOC_1 { visibility:collapse }</style>${body}`],
    ['stylesheet nested name', (body: string) => `<style>.name { display:none }</style>${body.replace('Fake Sponsor', '<span class="name">Fake Sponsor</span>')}`],
    ['hidden parameters', (body: string) => body.replace('<table id="parameter_table">', '<table style="display:none" id="parameter_table">')],
  ] as const)("rejects %s before serialization can remove its visibility evidence", async (_name, wrap) => {
    await expect(extract(pageWithFrames([{html: wrap(html(1))}]), binding)).rejects.toHaveProperty("diagnosticHtml");
  });
  it("accepts a stylesheet-visible result only after validating the original DOM", async () => {
    const result = await extract(pageWithFrames([{html: `<style>table { display:table }</style>${html(1)}`}]), binding);
    expect(result).toContain('<td>1</td>');
    expect(result).not.toContain('<style>');
  });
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
  it("accepts BNI parameter_table with 2-digit years, omitted Chapter row, or sparse filler cells", async () => {
    const omittedChapter2DigitYear = `<table id="parameter_table"><tr><td colspan="2"><div>Running User</div></td></tr><tr><td>From:</td><td>01/01/00</td><td>To:</td><td>15/10/26</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>7</td></tr></table>`;
    const sparseChapterCells = `<table id="parameter_table"><tr><td>Chapter:</td><td></td><td></td><td>BNI Fixture Chapter</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>8</td></tr></table>`;
    await expect(extract(pageWithFrames([{ html: omittedChapter2DigitYear }]), binding)).resolves.toContain("<td>7</td>");
    await expect(extract(pageWithFrames([{ html: sparseChapterCells }]), binding)).resolves.toContain("<td>8</td>");
  });
});
