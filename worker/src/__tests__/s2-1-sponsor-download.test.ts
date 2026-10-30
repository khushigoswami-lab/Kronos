// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Browser } from "playwright";
import { launchOfflineChromium, offlinePage } from "./helpers/offline-chromium";
import type { Page } from "playwright";
vi.mock("../config", () => ({ config: {} }));
vi.mock("../utils/logger", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/delays", () => ({ shortDelay: async () => {}, mediumDelay: async () => {}, longDelay: async () => {} }));
import * as download from "../browser/report-download";

describe("S2.1 sponsor lifetime dates", () => {
  it.each([
    ["sponsor", undefined, "01/01/2000"],
    ["existing visitor range", "01/01/2010", "01/01/2010"],
  ])("requests %s dates without changing the other report's range", async (_report, override, expectedStart) => {
    const dates = new Map<string, string>();
    const page = {
      locator: (selector: string) => ({ first: () => ({
        isVisible: async () => true, click: async () => {},
        inputValue: async () => dates.get(selector.includes("startDate") ? "start" : "end"),
        fill: async (value: string) => { dates.set(selector.includes("startDate") ? "start" : "end", value); },
      }) }), keyboard: { press: async () => {} },
    } as unknown as Page;
    const setRange = (download as unknown as { setSponsorLifetimeDateRange: (page: Page, start?: string) => Promise<void> }).setSponsorLifetimeDateRange;
    expect(setRange).toBeTypeOf("function");
    await setRange(page, override);
    expect(dates.get("start")).toBe(expectedStart);
    const now = new Date();
    expect(dates.get("end")).toBe(`${String(now.getDate()).padStart(2,"0")}/${String(now.getMonth()+1).padStart(2,"0")}/${now.getFullYear()}`);
  });
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseHtmlSponsorReport } from "../../../src/lib/import/html-parser";

const browserReference = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/browser-reference.html"), "utf8");
const wrongStagingReport = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/failed-staging.html"), "utf8");
function iframePage(contents: string[]) {
  return {
    locator: () => ({ all: async () => contents.map((html) => ({ evaluate: async () => true, elementHandle: async () => ({ contentFrame: async () => ({
      waitForSelector: async () => ({}),
      evaluate: async (fn: (input: unknown) => unknown, input: unknown) => {
        document.body.innerHTML = html;
        return fn(input);
      },
    }) }) })) }),
    evaluate: async () => [],
  } as unknown as Page;
}
const intended = { generation: "synthetic-go", chapterName: "Fixture Chapter", dateFrom: "01/01/2000", dateTo: "15/10/2026" };
describe("S2.1 actual staging wrong-report regression", () => {
  it("keeps the visible captured Sponsor structure importable after computed visibility validation", async () => {
    const params = `<table id="parameter_table"><tr><td>Chapter:</td><td>Fixture Chapter</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table>`;
    const extracted = await download.extractSponsorReportHtml(iframePage([params + browserReference]), intended);
    const parsed = parseHtmlSponsorReport(extracted);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.aggregatedByMember).toHaveLength(148);
    expect(parsed.data?.records).toHaveLength(537);
    expect(parsed.warnings).toContain('Ambiguous sponsor total: Person0442 Example');
  }, 60000);
  it("rejects the captured Visitor candidate alongside a Sponsor result instead of selecting either", async () => {
    // Captured source lacks date parameters; synthetic parameters test binding only.
    const params = `<table id="parameter_table"><tr><td>Chapter:</td><td>Fixture Chapter</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>15/10/2026</td></tr></table>`;
    await expect(download.extractSponsorReportHtml(iframePage([wrongStagingReport, params + browserReference]), intended)).rejects.toThrow(/ambiguous/i);
  }, 60000); // Full captured DOM computed-style validation is slower in jsdom.
  it("retains the captured Visitor document diagnostically and never returns sponsor import HTML", async () => {
    await expect(download.extractSponsorReportHtml(iframePage([wrongStagingReport]), intended)).rejects.toMatchObject({
      diagnosticHtml: expect.stringContaining("Visitor Name"),
    });
  });
});

it("rejects a sponsor date input that did not retain 01/01/2000", async () => {
  const page = { locator: () => ({ first: () => ({ isVisible: async () => true, click: async () => {}, fill: async () => {}, inputValue: async () => "01/01/2010" }) }), keyboard: { press: async () => {} } } as unknown as Page;
  await expect(download.setSponsorLifetimeDateRange(page)).rejects.toThrow("Sponsor lifetime date range could not be verified");
});

const chapterGrid = readFileSync(resolve("worker/src/__tests__/fixtures/s2-1/chapter-report-grid.html"), "utf8");

describe("S2.1 captured chapter grid selection in local Chromium", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await launchOfflineChromium(); });
  afterAll(async () => { await browser?.close(); });

  async function reportPage() {
    const page = await offlinePage(browser);
    page.setDefaultTimeout(500);
    // Offline only: prohibit requests even if a fixture accidentally gains a URL.
    await page.route("**/*", (route) => route.abort());
    await page.setContent(`<style>
      body > .MuiBox-root { display:grid; grid-template-columns:repeat(5, 180px); padding-top:80px; width:900px; }
      body > .MuiBox-root > div { height:80px; }
      p { margin:0; height:80px; display:flex; align-items:center; justify-content:center; }
      p + div { display:none; }
    </style><header><select><option>Fixture Country</option></select><select><option>Fixture Region</option></select><select><option>Fixture Chapter</option></select></header>${chapterGrid}`);
    await page.evaluate(() => {
      document.body.dataset.clicks = "[]";
      document.addEventListener("click", (event) => {
        const target = event.target as HTMLElement;
        if (target.closest('[role="dialog"]') || target.tagName === "INPUT") return;
        const grid = document.querySelector("body > .MuiBox-root")!;
        const card = Array.from(grid.children).find((entry) => entry.contains(target));
        const label = card?.querySelector('p, a, button, [role="menuitem"]');
        const title = label?.textContent?.trim() || label?.getAttribute("aria-label") || "";
        const clicks = JSON.parse(document.body.dataset.clicks!);
        clicks.push({ tag: target.tagName, text: target.textContent?.trim(), title });
        document.body.dataset.clicks = JSON.stringify(clicks);
        document.body.dataset.selected = title;
        if (!title) return;
        // Simulate only the report form; selection uses real browser DOM/hit testing.
        const dialog = document.createElement("div");
        dialog.setAttribute("role", "dialog");
        dialog.innerHTML = '<input name="startDate"><input name="endDate"><label>View on screen<input type="radio"></label><button>Go</button><button>Close</button>';
        dialog.querySelector("button")!.onclick = () => {
          const frame = document.createElement("iframe");
          const from = (dialog.querySelector('[name="startDate"]') as HTMLInputElement).value;
          const to = (dialog.querySelector('[name="endDate"]') as HTMLInputElement).value;
          frame.srcdoc = title === "Sponsor Report"
            ? `<table id="parameter_table"><tr><td>Chapter:</td><td>Fixture Chapter</td><td>From:</td><td>${from}</td><td>To:</td><td>${to}</td></tr></table><table id="report_main1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Example Member</td><td>2</td></tr></table>`
            : '<table id="report_main1"><tr><td colspan="2">Classification</td><td colspan="2">Company Name</td></tr><tr>' + '<td>Example</td>'.repeat(12) + '</tr></table>';
          dialog.append(frame);
        };
        document.body.append(dialog);
      });
    });
    return page;
  }

  it("opens the Sponsor leaf card when the captured grid also contains Visitor", async () => {
    const page = await reportPage();
    try {
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      const observed = await page.evaluate(() => ({ selected: document.body.dataset.selected, clicks: JSON.parse(document.body.dataset.clicks!) }));
      expect(observed.selected).toBe("Sponsor Report");
      expect(observed.clicks[0]).toEqual({ tag: "P", text: "Sponsor Report", title: "Sponsor Report" });
      expect(await page.locator('[name="startDate"]').inputValue()).toBe("01/01/2000");
    } finally { await page.close(); }
  }, 20000);

  it("still rejects a Sponsor download without the intended chapter binding", async () => {
    const page = await reportPage();
    try {
      const result = await download.downloadSponsorReport(page);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Missing intended Sponsor result binding/);
    } finally { await page.close(); }
  }, 20000);

  it("ignores an earlier hidden Sponsor card and clicks the visible leaf", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const grid = document.querySelector("body > .MuiBox-root")!;
        const original = Array.from(grid.children).find((card) => card.textContent?.includes("Sponsor Report"))!;
        const hidden = original.cloneNode(true) as HTMLElement;
        hidden.style.display = "none";
        grid.prepend(hidden);
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Sponsor Report");
    } finally { await page.close(); }
  }, 20000);

  it("fails closed without clicking when two visible Sponsor cards match", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const grid = document.querySelector("body > .MuiBox-root")!;
        const original = Array.from(grid.children).find((card) => card.textContent?.includes("Sponsor Report"))!;
        grid.append(original.cloneNode(true));
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/ambiguous/i);
      expect(await page.evaluate(() => JSON.parse(document.body.dataset.clicks!))).toEqual([]);
    } finally { await page.close(); }
  }, 20000);

  it.each([
    ["SPONSOR", "Sponsor Report", "01/01/2000", "14/10/2026"],
    ["PALMS", "Summary PALMS Report", "01/09/2026", "30/09/2026"],
    ["CHAPTER_ROSTER", "Chapter Roster Report", "", ""],
    ["MEMBER_TRAINING", "Member Training Report", "01/01/2011", "30/11/2026"],
    ["VISITOR", "Chapter Visitor Report", "01/01/2010", "14/10/2026"],
  ] as const)("keeps %s selection and its date range", async (type, title, start, end) => {
    const page = await reportPage();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 14, 12));
    try {
      const result = await download.downloadReport(page, type, "2026-09", undefined, undefined, type === "SPONSOR" ? "Fixture Chapter" : undefined);
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe(title);
      expect(await page.locator('[name="startDate"]').inputValue()).toBe(start);
      expect(await page.locator('[name="endDate"]').inputValue()).toBe(end);
    } finally { vi.useRealTimers(); await page.close(); }
  }, 20000);

  it("finds the unique Sponsor leaf after using the search box", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const card = Array.from(document.querySelector("body > .MuiBox-root")!.children)
          .find((entry) => entry.textContent?.includes("Sponsor Report")) as HTMLElement;
        card.style.display = "none";
        document.querySelector("input")!.addEventListener("input", (event) => {
          if ((event.target as HTMLInputElement).value === "sponsor") card.style.display = "";
        });
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.locator('input[placeholder="Search Reports"]').inputValue()).toBe("sponsor");
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Sponsor Report");
    } finally { await page.close(); }
  }, 20000);

  it("uses the same safe leaf selection when the report list loads late", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const card = Array.from(document.querySelector("body > .MuiBox-root")!.children)
          .find((entry) => entry.textContent?.includes("Sponsor Report")) as HTMLElement;
        card.style.display = "none";
        document.querySelector("input")!.addEventListener("keydown", (event) => {
          if ((event as KeyboardEvent).key === "Enter") setTimeout(() => { card.style.display = ""; }, 200);
        });
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      const clicks = await page.evaluate(() => JSON.parse(document.body.dataset.clicks!));
      expect(clicks[0]).toEqual({ tag: "P", text: "Sponsor Report", title: "Sponsor Report" });
    } finally { await page.close(); }
  }, 20000);

  it("rejects a multi-report ancestor even when it starts with Chapter and ends with Sponsor", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const grid = document.querySelector("body > .MuiBox-root")!;
        const roster = Array.from(grid.children).find((entry) => entry.textContent?.includes("Chapter Roster Report"))!;
        grid.prepend(roster);
        for (const badge of Array.from(grid.querySelectorAll("p + div"))) badge.remove();
        const sponsor = Array.from(grid.children).find((entry) => entry.textContent?.includes("Sponsor Report"))!;
        grid.append(sponsor);
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Sponsor Report");
      expect(await page.evaluate(() => JSON.parse(document.body.dataset.clicks!)[0].tag)).toBe("P");
    } finally { await page.close(); }
  }, 20000);

  it.each(["link", "button", "menuitem"])("retains selection of a %s with an accessible report name", async (role) => {
    const page = await reportPage();
    try {
      await page.evaluate((role) => {
        const title = Array.from(document.querySelectorAll("p")).find((entry) => entry.textContent === "Sponsor Report")!;
        title.outerHTML = `<a role="${role}" aria-label="Sponsor Report" style="display:block;height:80px"></a>`;
      }, role);
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Sponsor Report");
    } finally { await page.close(); }
  }, 20000);

  it("fails closed across visible text and accessible-only report actions", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const card = document.createElement("div");
        card.innerHTML = '<a role="button" aria-label="Sponsor Report" style="display:block;height:80px"></a>';
        document.querySelector("body > .MuiBox-root")!.append(card);
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/ambiguous/i);
      expect(await page.evaluate(() => JSON.parse(document.body.dataset.clicks!))).toEqual([]);
    } finally { await page.close(); }
  }, 20000);

  it("treats a link with a nested split title as one report action", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const title = Array.from(document.querySelectorAll("p")).find((entry) => entry.textContent === "Sponsor Report")!;
        title.innerHTML = "<span>Sponsor </span><span>Report</span>";
        const link = document.createElement("a");
        link.setAttribute("role", "link");
        link.setAttribute("aria-label", "Sponsor Report");
        title.replaceWith(link);
        link.append(title);
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Sponsor Report");
    } finally { await page.close(); }
  }, 20000);

  it("rejects ambiguity across both accepted Sponsor title patterns", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const grid = document.querySelector("body > .MuiBox-root")!;
        const original = Array.from(grid.children).find((entry) => entry.textContent?.includes("Sponsor Report"))!;
        const duplicate = original.cloneNode(true) as HTMLElement;
        duplicate.querySelector("p")!.textContent = "Chapter Sponsor Report";
        grid.append(duplicate);
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/ambiguous/i);
      expect(await page.evaluate(() => JSON.parse(document.body.dataset.clicks!))).toEqual([]);
    } finally { await page.close(); }
  }, 20000);

  it("never opens Visitor when the only Sponsor title stays hidden", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const card = Array.from(document.querySelector("body > .MuiBox-root")!.children)
          .find((entry) => entry.textContent?.includes("Sponsor Report")) as HTMLElement;
        card.style.display = "none";
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Report not found/);
      expect(await page.evaluate(() => JSON.parse(document.body.dataset.clicks!))).toEqual([]);
    } finally { await page.close(); }
  }, 20000);

  it("opens Summary PALMS Report even when the grid also contains a separate PALMS Report card", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const grid = document.querySelector("body > .MuiBox-root")!;
        const emptyCard = Array.from(grid.children).find((entry) => entry.querySelector("p")?.textContent === "")!;
        emptyCard.querySelector("p")!.textContent = "PALMS Report";
      });
      const result = await download.downloadPalmsReport(page, "2026-09", "Fixture Chapter");
      expect(result.success).toBe(true);
      expect(await page.evaluate(() => document.body.dataset.selected)).toBe("Summary PALMS Report");
    } finally { await page.close(); }
  }, 20000);

  it("rejects a Sponsor download when parameter_table omits Chapter: and the UI is on the wrong chapter", async () => {
    const page = await reportPage();
    try {
      await page.evaluate(() => {
        const selects = document.querySelectorAll("header select");
        selects[2].innerHTML = "<option>Other Chapter</option>";
      });
      const result = await download.downloadSponsorReport(page, undefined, "Fixture Chapter");
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Fixture Chapter/);
      expect(await page.evaluate(() => document.body.dataset.selected || "")).toBe("");
    } finally { await page.close(); }
  }, 20000);

  it.each([
    ["an empty table", [] as { date: string; status: string }[], false],
    ["a table with an unknown status", [{ date: "14/10/2026", status: "Pending" }], false],
    ["all meetings Complete", [{ date: "14/10/2026", status: "Complete" }], true],
  ])("Slips Audit non-strict NO_DRAFT handling for %s", async (_label, rows, expectedSuccess) => {
    const page = await reportPage();
    try {
      await page.evaluate((tableRows) => {
        const nav = document.createElement("div");
        nav.innerHTML = "<button>Operations</button><button>Meeting Management</button><button>View PALMS Summary</button><button>View Reports</button>";
        document.body.append(nav);
        const table = document.createElement("table");
        table.innerHTML =
          "<tr><th>Meeting Date</th><th>Status</th></tr>" +
          tableRows.map((r) => `<tr><td>${r.date}</td><td><a>${r.status}</a></td></tr>`).join("");
        document.body.append(table);
      }, rows);
      const result = await download.downloadSlipsAuditReport(page, null, "WEDNESDAY", "Fixture Chapter");
      expect(result.success).toBe(expectedSuccess);
      if (!expectedSuccess) {
        expect(result.error).toBe("Slips Audit: Complete rows could not be verified");
      }
    } finally { await page.close(); }
  }, 20000);
});
