import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Browser } from "playwright";
import { launchOfflineChromium, offlinePage } from "./helpers/offline-chromium";
import { nativeDetailsCases, nativeDetailsReport, hiddenNativeFields } from "../../../src/lib/import/__tests__/fixtures/s2-1/native-details-cases";
import { parseHtmlSponsorReport } from "../../../src/lib/import/html-parser";
vi.mock("../config", () => ({ config:{} }));
vi.mock("../utils/logger", () => ({logger:{debug:vi.fn(), info:vi.fn(), warn:vi.fn(), error:vi.fn()}}));
import { extractSponsorReportHtml } from "../browser/report-download";
const binding = {generation:"synthetic-go", chapterName:"Fixture Chapter", dateFrom:"01/01/2000", dateTo:"15/10/2026"};

describe("FIX4 native Chromium details extraction", () => {
  // Collapsed iframe tables intentionally consume a 4s visibility wait before
  // diagnostic extraction; CI browser overhead can exceed the 5s default.
  const nativeExtractionTimeoutMs = 10_000;
  let browser: Browser;
  beforeAll(async () => { browser = await launchOfflineChromium(); });
  afterAll(async () => { await browser?.close(); });

  it("blocks external fetches in the offline browser context", async () => {
    const page = await offlinePage(browser);
    try {
      await page.setContent('<p>Local fixture</p>');
      expect(await page.evaluate(async () => { try { await fetch('https://synthetic.invalid/blocked'); return false; } catch { return true; } })).toBe(true);
    } finally { await page.context().close(); }
  });

  for (const location of ["document", "dialog", "embedding"] as const) {
    it.each(nativeDetailsCases)(`${location}: $name has visible=$visible before serialization`, async ({wrap, visible}) => {
      const page = await offlinePage(browser);
      try {
        if (location === "dialog") await page.setContent(wrap(`<div role="dialog">${nativeDetailsReport}</div>`));
        else {
          await page.setContent(location === "embedding" ? wrap('<iframe></iframe>') : '<iframe></iframe>');
          const frame = await page.locator('iframe').elementHandle().then(handle => handle!.contentFrame());
          await frame!.setContent(location === "document" ? wrap(nativeDetailsReport) : nativeDetailsReport);
        }
        const probe = location === "dialog" ? page.locator('#parameter_table') : location === "embedding" ? page.locator('iframe') : page.frameLocator('iframe').locator('#parameter_table');
        // Native layout is an independent oracle for the structural expectations.
        expect(await probe.isVisible()).toBe(visible);
        if (visible) {
          const extracted = await extractSponsorReportHtml(page, binding);
          expect(parseHtmlSponsorReport(extracted).authority?.groups).toEqual([{sponsorName:"Fake Sponsor", total:1, complete:true}]);
        } else await expect(extractSponsorReportHtml(page, binding)).rejects.toHaveProperty('diagnosticHtml');
      } finally { await page.context().close(); }
    }, nativeExtractionTimeoutMs);
  }
  it.each(hiddenNativeFields)("rejects collapsed $name within an otherwise visible report", async ({source}) => {
    const page = await offlinePage(browser);
    try {
      await page.setContent(`<div role="dialog">${source}</div>`);
      await expect(extractSponsorReportHtml(page,binding)).rejects.toHaveProperty('diagnosticHtml');
    } finally { await page.context().close(); }
  });
  it("keeps a collapsed competing source ambiguous", async () => {
    const page = await offlinePage(browser);
    try {
      const table = nativeDetailsReport.slice(nativeDetailsReport.indexOf('<table id="__bookmark_1">'));
      await page.setContent(`<div role="dialog">${nativeDetailsReport}<details>${table}</details></div>`);
      await expect(extractSponsorReportHtml(page,binding)).rejects.toHaveProperty('diagnosticHtml');
    } finally { await page.context().close(); }
  });
});
