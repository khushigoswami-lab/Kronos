// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "playwright";
import type { Browser } from "playwright";
import { launchOfflineChromium, offlinePage } from "../../../../../../../worker/src/__tests__/helpers/offline-chromium";
import { nativeDetailsCases } from "../../../../../../lib/import/__tests__/fixtures/s2-1/native-details-cases";
vi.mock("../../../../../../../worker/src/config", () => ({ config: {} }));
vi.mock("../../../../../../../worker/src/utils/logger", () => ({ logger: {debug:vi.fn(), info:vi.fn(), warn:vi.fn(), error:vi.fn()} }));
import { extractSponsorReportHtml } from "../../../../../../../worker/src/browser/report-download";

const { tx, claim, retention, CURRENT_MONTH, ROLLING_6_MONTHS } = vi.hoisted(() => {
  const now = new Date();
  return {
    tx: {
      chapter: { findUnique: vi.fn() }, member: { findMany: vi.fn() },
      rawActivityData: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
      bniFetchHistory: { findFirst: vi.fn(), create: vi.fn() },
    },
    claim: vi.fn(),
    retention: vi.fn(),
    CURRENT_MONTH: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    ROLLING_6_MONTHS: Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - index, 1);
      return `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    }),
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock("@/lib/scoring/calculator", () => ({
  recalculateAllScores: vi.fn().mockResolvedValue(undefined),
  getRolling6Months: () => ROLLING_6_MONTHS,
}));
vi.mock("@/lib/internal-bni-fetch-job-claim", () => ({
  withClaimedBniSubmission: claim,
  InternalBniSubmissionConflictError: class extends Error { status = 409; },
  isInternalBniSubmissionError: () => false,
}));
// The filesystem boundary is mocked here; real disk and timer behaviour has its own suite.
vi.mock("@/lib/import/s2-1-sponsor-retention", () => ({ retainFailedSponsorHtml: retention }));

let POST: typeof import("../route").POST;
const jobId = "11111111-1111-4111-8111-111111111111";
// Both visible and collapsed 537-row references exceed 5s under CI load.
const FULL_REFERENCE_DOM_TIMEOUT_MS = 30_000;
const capture = { status: "saved", captureId: "synthetic-capture", sha256: "fake-hash", bytes: 180, expiresAt: "2026-10-21T00:00:00.000Z" };
function html(sponsor = "Person0001 Example") {
  return `<!-- SPONSOR REPORT --><!-- BNI_CONNECT_ACTIVE_CHAPTER=Fixture Chapter -->
    <table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr>
    <tr id="__TOC_1"><td>${sponsor}</td><td>7</td></tr></table>`;
}
async function submit(htmlContent: string, key = "synthetic-s2-1-key", diagnosticOnly = false) {
  return POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType: "SPONSOR", workerId: "s2-1-worker", reportMonth: CURRENT_MONTH, htmlContent, diagnosticOnly }),
  }));
}
beforeAll(async () => {
  process.env.WORKER_API_KEY = "synthetic-s2-1-key";
  ({ POST } = await import("../route"));
});
beforeEach(() => {
  vi.clearAllMocks();
  tx.chapter.findUnique.mockResolvedValue({ name: "Fixture Chapter" });
  tx.member.findMany.mockResolvedValue([{ id: "member-1", firstName: "Person0001", lastName: "Example" }]);
  tx.rawActivityData.findFirst.mockResolvedValue(null);
  tx.rawActivityData.create.mockResolvedValue({ id: "new-row" });
  tx.rawActivityData.updateMany.mockResolvedValue({ count: 1 });
  tx.bniFetchHistory.findFirst.mockResolvedValue(null);
  tx.bniFetchHistory.create.mockResolvedValue({});
  retention.mockResolvedValue(capture);
  claim.mockImplementation(async (_input, apply) => ({
    chapterId: "chapter-1", replayed: false,
    result: await apply({ tx, job: { id: jobId, chapterId: "chapter-1", reportMonth: CURRENT_MONTH, triggeredBy: "BNI_WORKER" } }),
  }));
});
describe("S2.1 sponsor submission integrity", () => {
  it("records a server-only capture receipt when parsing fails without writing member values", async () => {
    const failed = '<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr></table>';
    const response = await submit(failed);
    const body = await response.json();
    expect(body).toMatchObject({ success: false, sponsorsProcessed: 0 });
    expect(body).not.toHaveProperty("failedSponsorPayload");
    expect(body).not.toHaveProperty("htmlContent");
    expect(retention).toHaveBeenCalledWith(jobId, failed);
    expect(tx.bniFetchHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ success: false, metadata: expect.objectContaining({ failedSponsorPayload: capture }) }),
    }));
    expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
    expect(tx.rawActivityData.update).not.toHaveBeenCalled();
    expect(tx.rawActivityData.create).not.toHaveBeenCalled();
  });
  it("keeps capture storage failure diagnostic and never clears existing values", async () => {
    retention.mockRejectedValueOnce(new Error("synthetic disk failure"));
    const response = await submit("<!-- SPONSOR REPORT -->" + " ".repeat(130));
    expect(await response.json()).toMatchObject({ success: false });
    expect(tx.bniFetchHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ metadata: expect.objectContaining({ failedSponsorPayload: { status: "unavailable" } }) }),
    }));
    expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  });
  it("imports the exact active name's reported total and counts sponsors in history", async () => {
    const response = await submit(html());
    expect(await response.json()).toMatchObject({ success: true, sponsorsProcessed: 1, membersUpdated: 1, unmatchedSponsors: [] });
    expect(tx.member.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId: "chapter-1", status: "ACTIVE" } }));
    expect(tx.rawActivityData.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ memberId: "member-1", rawRowData: { lifetimeSponsorships: 7 } }) }));
    expect(tx.bniFetchHistory.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ recordsFound: 1, recordsImported: 1 }) }));
    expect(retention).not.toHaveBeenCalled();
  });
  it.each(["Person0002 Example", "Person0001Example", "Dr Person0001 Example"])("lists the nonexact name %s without assigning its lifetime total", async (name) => {
    const response = await submit(html(name));
    expect(await response.json()).toMatchObject({ success: true, membersUpdated: 0, unmatchedSponsors: [name] });
    expect(tx.rawActivityData.create).not.toHaveBeenCalled();
  });
  it("preserves both active IDs for an ambiguous exact full name and persists its diagnostic", async () => {
    tx.member.findMany.mockResolvedValueOnce([
      { id: "member-1", firstName: "Person0001", lastName: "Example" },
      { id: "member-2", firstName: "Person0001", lastName: "Example" },
    ]);
    const body = await (await submit(completeLifetimeHtml())).json();
    expect(body).toMatchObject({ membersUpdated: 0, unmatchedSponsors: [] });
    expect(body.warnings).toContain("Ambiguous active sponsor identity: Person0001 Example");
    expect(tx.rawActivityData.create).not.toHaveBeenCalled();
    expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
    expect(tx.bniFetchHistory.create.mock.calls[0][0].data.metadata.warnings).toContain("Ambiguous active sponsor identity: Person0001 Example");
  });
  it("does not capture unauthenticated HTML", async () => {
    expect((await submit(html(), "wrong-key")).status).toBe(401);
    expect(retention).not.toHaveBeenCalled();
  });
  it("does not parse or capture a replayed receipt", async () => {
    claim.mockResolvedValueOnce({ chapterId: "chapter-1", replayed: true, result: { success: false, response: { success: false } } });
    expect(await (await submit(html())).json()).toMatchObject({ success: false, replayed: true });
    expect(retention).not.toHaveBeenCalled();
    expect(tx.bniFetchHistory.create).not.toHaveBeenCalled();
  });
});

function completeLifetimeHtml(total = 2) {
  const now = new Date();
  const end = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  return html().replace('<table id="__bookmark_1">', `<table id="parameter_table"><tr><td>From:</td><td>01/01/2000</td><td>To:</td><td>${end}</td></tr></table><table id="__bookmark_1">`)
    .replace('<td>7</td>', `<td>${total}</td>`).replace('</table>', '</table>')
    .replace(/<\/table>$/, Array.from({ length: total }, (_, index) => `<tr><td></td><td></td><td></td><td>Fake Recipient${index}</td><td>Fake Region</td><td>Fake Chapter</td><td>01/10/2026</td></tr>`).join('') + '</table>');
}

function persistedSponsorFacts() {
  const facts = {lifetime:9, monthly:[6,5,4,3,2,1]};
  tx.rawActivityData.findFirst.mockImplementation(async () => ({id:'existing-1', rawRowData:{lifetimeSponsorships:facts.lifetime}}));
  tx.rawActivityData.updateMany.mockImplementation(async ({data}) => {
    if (data.sponsorships === 0) facts.monthly.fill(0);
    if (typeof data.rawRowData?.lifetimeSponsorships === 'number') facts.lifetime = data.rawRowData.lifetimeSponsorships;
    return {count:1};
  });
  return facts;
}

it.each(nativeDetailsCases)('FIX4 actual route: $name has visible=$visible', async ({name, wrap, visible}) => {
  const facts = persistedSponsorFacts();
  const source = wrap(completeLifetimeHtml(2));
  const response = await (await submit(source)).json();
  console.info('FIX4_ROUTE_OBSERVATION', JSON.stringify({name, visible, response, facts, captures:retention.mock.calls.length}));
  expect.soft(response.success).toBe(visible);
  expect.soft(facts).toEqual(visible ? {lifetime:2, monthly:[0,0,0,0,0,0]} : {lifetime:9, monthly:[6,5,4,3,2,1]});
  if (!visible) {
    expect(retention).toHaveBeenCalledWith(jobId, source);
    expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
    expect(tx.rawActivityData.update).not.toHaveBeenCalled();
    expect(tx.rawActivityData.create).not.toHaveBeenCalled();
  }
});

it('FIX4 actual route preserves the collapsed 537-detail reference and captures it', async () => {
  const facts = persistedSponsorFacts();
  tx.member.findMany.mockResolvedValue([{id:'member-1', firstName:'Person0002', lastName:'Example'}]);
  const reference = readFileSync(resolve('src/lib/import/__tests__/fixtures/s2-1/browser-reference.html'),'utf8');
  const parameters = completeLifetimeHtml(2).split('<table id="__bookmark_1">')[0];
  const source = `<details><summary>Collapsed</summary>${parameters}${reference}</details>`;
  const response = await (await submit(source)).json();
  console.info('FIX4_REFERENCE_OBSERVATION', JSON.stringify({response,facts,captures:retention.mock.calls.length}));
  expect.soft(response.success).toBe(false);
  expect.soft(facts).toEqual({lifetime:9,monthly:[6,5,4,3,2,1]});
  expect(retention).toHaveBeenCalledWith(jobId,source);
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
}, FULL_REFERENCE_DOM_TIMEOUT_MS);

describe('FIX4 native Chromium extraction to actual route', () => {
  // Hidden iframe tables deliberately exhaust the extractor's 4s visibility
  // wait. Allow browser startup/route work beyond Vitest's 5s default in CI.
  const nativeExtractionTimeoutMs = 10_000;
  let browser: Browser;
  beforeAll(async () => { browser = await launchOfflineChromium(); });
  afterAll(async () => { await browser?.close(); });
  for (const location of ['document','embedding'] as const) {
    it.each(nativeDetailsCases.filter(entry => !entry.visible))(`${location}: $name preserves stored facts and captures the rejected result`, async ({name, wrap}) => {
      const facts = persistedSponsorFacts();
      const source = completeLifetimeHtml(2).replace('<td>From:</td>', '<td>Chapter:</td><td>Fixture Chapter</td><td>From:</td>');
      const dateTo = source.match(/<td>To:<\/td><td>([^<]+)/)![1];
      const page = await offlinePage(browser);
      try {
        await page.setContent(location === 'embedding' ? wrap('<iframe></iframe>') : '<iframe></iframe>');
        const frame = await page.locator('iframe').elementHandle().then(handle => handle!.contentFrame());
        await frame!.setContent(location === 'document' ? wrap(source) : source);
        let extracted = '', diagnosticOnly = false;
        try { extracted = await extractSponsorReportHtml(page,{generation:'fixture-go',chapterName:'Fixture Chapter',dateFrom:'01/01/2000',dateTo}); }
        catch (error) { extracted = (error as {diagnosticHtml:string}).diagnosticHtml; diagnosticOnly = true; }
        expect(extracted).toBeTypeOf('string');
        const response = await (await submit(extracted,'synthetic-s2-1-key',diagnosticOnly)).json();
        console.info('FIX4_EXTRACTION_ROUTE_OBSERVATION', JSON.stringify({name,location,diagnosticOnly,response,facts,captures:retention.mock.calls.length}));
        expect.soft(diagnosticOnly).toBe(true);
        expect.soft(response.success).toBe(false);
        expect.soft(facts).toEqual({lifetime:9,monthly:[6,5,4,3,2,1]});
        expect(retention).toHaveBeenCalledWith(jobId,extracted);
        expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
        expect(tx.rawActivityData.update).not.toHaveBeenCalled();
        expect(tx.rawActivityData.create).not.toHaveBeenCalled();
      } finally { await page.context().close(); }
    }, nativeExtractionTimeoutMs);
  }
});
const hiddenSources = [
  ['inline ancestor', (body: string) => `<div style="display:none">${body}</div>`],
  ['stylesheet ancestor', (body: string) => `<style>.concealed { display:none }</style><div class="concealed">${body}</div>`],
  ['stylesheet table', (body: string) => `<style>#__bookmark_1 { visibility:hidden }</style>${body}`],
] as const;
const invisibleAuthorities = [
  'style="opacity:0"', 'style="opacity:0.0"', 'style="OPACITY : +0.000 !IMPORTANT"',
  'style="opacity:0%"', 'style="opacity:0e0"', 'style="opacity:-1"',
  'style="opacity:1; opacity:0"', 'style="opacity:0!important; opacity:1"',
  'style="opac/**/ity:0"', 'style="opac\\69ty:0"', 'style="opacity:calc(0)"',
  'style="opacity:var(--invisible)"', 'style="content-visibility:hidden"',
  'aria-hidden="TRUE"', 'aria-hidden=" True "', 'aria-hidden="true"',
  'aria-hidden="\tTrUe\n"',
] as const;
it.each(invisibleAuthorities)('FIX3 actual route preserves ALL stored values and captures invisible wrapper %s', async attribute => {
  const facts = persistedSponsorFacts();
  const source = `<div ${attribute}>${completeLifetimeHtml(1)}</div>`;
  const response = await (await submit(source)).json();
  console.info('FIX3_ROUTE_OBSERVATION', JSON.stringify({attribute, facts, response, captures:retention.mock.calls.length}));
  expect.soft(facts.monthly).toEqual([6,5,4,3,2,1]);
  expect.soft(facts.lifetime).toBe(9);
  expect.soft(response).toMatchObject({success:false, membersUpdated:0});
  expect(retention).toHaveBeenCalledWith(jobId, source);
  expect(tx.bniFetchHistory.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({success:false, metadata:expect.objectContaining({failedSponsorPayload:capture})})}));
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.update).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
});
it.each(['style="opacity:.75; display:table; visibility:visible"', 'aria-hidden=" FALSE "', 'style="--opacity:0; opacity:1"'])(
  'FIX3 actual route accepts a visible complete current report %s', async attribute => {
    const facts = persistedSponsorFacts();
    expect(await (await submit(`<div ${attribute}>${completeLifetimeHtml(1)}</div>`)).json()).toMatchObject({success:true, membersUpdated:1});
    expect(facts).toEqual({lifetime:1, monthly:[0,0,0,0,0,0]});
    expect(retention).not.toHaveBeenCalled();
  });
// Full 537-row DOM validation plus route execution exceeded 5s in CI2453.
it('FIX3 actual route accepts the visible 537-detail reference with current lifetime parameters', async () => {
  const reference = readFileSync(resolve('src/lib/import/__tests__/fixtures/s2-1/browser-reference.html'),'utf8');
  const parameters = completeLifetimeHtml(1).split('<table id="__bookmark_1">')[0];
  tx.member.findMany.mockResolvedValue([{id:'member-1', firstName:'Person0002', lastName:'Example'}]);
  const facts = persistedSponsorFacts();
  const body = await (await submit(parameters+reference)).json();
  expect(body).toMatchObject({success:true, sponsorsProcessed:148, membersUpdated:1});
  expect(facts).toEqual({lifetime:2, monthly:[0,0,0,0,0,0]});
  expect(body.warnings).toContain('Ambiguous sponsor total: Person0442 Example');
  expect(retention).not.toHaveBeenCalled();
}, FULL_REFERENCE_DOM_TIMEOUT_MS);
it.each(hiddenSources)('actual route preserves six monthly values and lifetime 9 for direct %s content', async (_name, wrap) => {
  const facts = persistedSponsorFacts();
  const source = wrap(completeLifetimeHtml(1));
  const response = await (await submit(source)).json();
  expect.soft(facts.monthly).toEqual([6,5,4,3,2,1]);
  expect.soft(facts.lifetime).toBe(9);
  expect(facts).toEqual({lifetime:9, monthly:[6,5,4,3,2,1]});
  expect(response).toMatchObject({success:false, membersUpdated:0});
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.update).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
});
it.each(hiddenSources)('actual extraction-to-route retains %s content diagnostically without destructive corrections', async (_name, wrap) => {
  const facts = persistedSponsorFacts();
  const source = wrap(completeLifetimeHtml(1).replace('<td>From:</td>', '<td>Chapter:</td><td>Fixture Chapter</td><td>From:</td>'));
  const end = source.match(/<td>To:<\/td><td>([^<]+)/)![1];
  const page = {
    locator: () => ({all:async () => [{evaluate:async () => true, elementHandle:async () => ({contentFrame:async () => ({
      waitForSelector:async () => ({}),
      evaluate:async (fn: (input: unknown) => unknown, input: unknown) => {
        const saved = document.documentElement.innerHTML;
        document.body.innerHTML = source;
        try {return fn(input);} finally {document.documentElement.innerHTML = saved;}
      },
    })})}]}), evaluate:async () => [],
  } as unknown as Page;
  let rejected: unknown;
  try { await extractSponsorReportHtml(page, {generation:'fixture-go', chapterName:'Fixture Chapter', dateFrom:'01/01/2000', dateTo:end}); }
  catch (error) { rejected = error; }
  expect(rejected).toHaveProperty('diagnosticHtml');
  const captured = (rejected as {diagnosticHtml:string}).diagnosticHtml;
  expect(await (await submit(captured, 'synthetic-s2-1-key', true)).json()).toMatchObject({success:false, membersUpdated:0});
  expect(retention).toHaveBeenCalledWith(jobId, captured);
  expect(facts).toEqual({lifetime:9, monthly:[6,5,4,3,2,1]});
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
});
it.each(['other-report','__bookmark_2',''])('actual route preserves monthly and lifetime facts for competing Sponsor table ID %s', async id => {
  const facts = persistedSponsorFacts();
  const first = completeLifetimeHtml(1);
  const second = completeLifetimeHtml(9).match(/<table id="__bookmark_1">[\s\S]*$/)![0].replace('id="__bookmark_1"', id ? `id="${id}"` : '');
  const response = await (await submit(first+second)).json();
  expect.soft(facts.monthly).toEqual([6,5,4,3,2,1]);
  expect.soft(facts.lifetime).toBe(9);
  expect(facts).toEqual({lifetime:9, monthly:[6,5,4,3,2,1]});
  expect(response).toMatchObject({success:false, membersUpdated:0});
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
  expect(retention).toHaveBeenCalledWith(jobId, first+second);
});
it("corrects a stale higher total only from a complete verified lifetime report, preserving sibling JSON and CAS", async () => {
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9, sibling: { fact: 3 } } });
  expect(await (await submit(completeLifetimeHtml())).json()).toMatchObject({ success: true });
  expect(tx.rawActivityData.updateMany).toHaveBeenCalledWith({ where: { id: "existing-1", rawRowData: { equals: { lifetimeSponsorships: 9, sibling: { fact: 3 } } } }, data: { rawRowData: { lifetimeSponsorships: 2, sibling: { fact: 3 } } } });
});

it("a commented phantom zero cannot inherit the visible group's downward authority", async () => {
  tx.member.findMany.mockResolvedValue([
    { id: "member-1", firstName: "Person0001", lastName: "Example" },
    { id: "phantom", firstName: "Fake", lastName: "Target" },
  ]);
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9, sibling: true } });
  const content = completeLifetimeHtml().replace('<tr id="__TOC_1">', '<!-- <tr id="__TOC_99"><td>Fake Target</td><td>0</td></tr> --><tr id="__TOC_1">');
  expect(await (await submit(content)).json()).toMatchObject({ sponsorsProcessed: 1, membersUpdated: 1 });
  expect(tx.rawActivityData.updateMany.mock.calls.some(([args]) => args.data.rawRowData?.lifetimeSponsorships === 0)).toBe(false);
  expect(tx.rawActivityData.updateMany.mock.calls.filter(([args]) => args.data.sponsorships === 0).every(([args]) => args.where.memberId.in.every((id: string) => id === "member-1"))).toBe(true);
});

it.each(["99/99/9999", "31/02/2026", "29/02/2025"])("invalid calendar detail %s cannot lower lifetime or reset monthly counts", async (invalid) => {
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9 } });
  const content = completeLifetimeHtml().replaceAll("01/10/2026", invalid);
  expect(await (await submit(content)).json()).toMatchObject({ lifetimeConflicts: ["Person0001 Example"] });
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
});

it.each(["missing-period", "partial-period"])("does not infer rolling-month zeros from a %s report", async mode => {
  const content = mode === "missing-period"
    ? completeLifetimeHtml().replace(/<table id="parameter_table">.*?<\/table>/, "")
    : completeLifetimeHtml().replace("01/01/2000", "01/10/2026");
  await submit(content);
  expect(tx.rawActivityData.updateMany.mock.calls.some(([args]) => args.data.sponsorships === 0)).toBe(false);
});

it("retains a diagnostic-only rejection even if its HTML is a valid report, without importing", async () => {
  const content = completeLifetimeHtml();
  const response = await POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": "synthetic-s2-1-key", "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType: "SPONSOR", workerId: "s2-1-worker", reportMonth: CURRENT_MONTH, htmlContent: content, diagnosticOnly: true }),
  }));
  expect(await response.json()).toMatchObject({ success: false, membersUpdated: 0 });
  expect(retention).toHaveBeenCalledWith(jobId, content);
  expect(tx.member.findMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
  expect(tx.bniFetchHistory.create.mock.calls[0][0].data).toMatchObject({ success: false, metadata: { diagnosticOnly: true, failedSponsorPayload: capture } });
});

it("never imports a visitor report through either ordinary or diagnostic submission", async () => {
  const wrong = '<!-- SPONSOR REPORT --><table id="__bookmark_1"><tr><th>Visitor Name</th><th>Visit Date</th></tr><tr><td>Fake Visitor</td><td>01/10/2026</td></tr></table>';
  expect(await (await submit(wrong)).json()).toMatchObject({ success: false });
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
  expect(tx.rawActivityData.create).not.toHaveBeenCalled();
});

it.each(["PALMS", "SLIPS_AUDIT"])("rejects diagnostic mode for %s before entering the claimed callback", async reportType => {
  const response = await POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": "synthetic-s2-1-key", "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType, workerId: "s2-1-worker", htmlContent: completeLifetimeHtml(), diagnosticOnly: true }),
  }));
  expect(response.status).toBe(400);
  expect(claim).not.toHaveBeenCalled();
  expect(retention).not.toHaveBeenCalled();
});

it("binds diagnostic mode into the claim payload and never recalculates a rejected result", async () => {
  const { recalculateAllScores } = await import("@/lib/scoring/calculator");
  const content = completeLifetimeHtml();
  await POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": "synthetic-s2-1-key", "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType: "SPONSOR", workerId: "s2-1-worker", htmlContent: content, diagnosticOnly: true }),
  }));
  expect(claim.mock.calls[0][0].payload).toMatchObject({ htmlContent: content, diagnosticOnly: true });
  expect(recalculateAllScores).not.toHaveBeenCalled();
});
it.each(["missing-dates", "partial", "wrong-start"])("preserves stale higher lifetime for %s report with explicit diagnostics", async (mode) => {
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9, sibling: true } });
  let content = completeLifetimeHtml();
  if (mode === "missing-dates") content = html();
  if (mode === "partial") content = content.replace('<td>2</td>', '<td>3</td>');
  if (mode === "wrong-start") content = content.replace('01/01/2000', '01/01/2010');
  const body = await (await submit(content)).json();
  expect(body.lifetimeConflicts).toEqual(["Person0001 Example"]);
  expect(tx.rawActivityData.updateMany.mock.calls.some(([args]) => args.data.rawRowData)).toBe(false);
});
it("lists ambiguity in the job result and excludes unmatched members from the metric reset", async () => {
  const content = completeLifetimeHtml().replace(/<\/table>$/, '<tr id="__TOC_2"><td>Fake Ambiguous</td><td>1</td></tr><tr id="__TOC_3"><td>Fake Ambiguous</td><td>2</td></tr></table>');
  const body = await (await submit(content)).json();
  expect(body.warnings).toContain("Ambiguous sponsor total: Fake Ambiguous");
  expect(tx.rawActivityData.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ memberId: { in: ["member-1"] } }) }));
});

it("retains non-object JSON and reports a failed lifetime CAS instead of hiding the conflict", async () => {
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: ["historical", "facts"] });
  expect(await (await submit(completeLifetimeHtml())).json()).toMatchObject({ lifetimeConflicts: ["Person0001 Example"] });
  expect(tx.rawActivityData.updateMany.mock.calls.some(([args]) => args.data.rawRowData)).toBe(false);
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9, sibling: true } });
  tx.rawActivityData.updateMany.mockResolvedValue({ count: 0 });
  expect(await (await submit(completeLifetimeHtml())).json()).toMatchObject({ lifetimeConflicts: ["Person0001 Example"] });
});
it("rejects a complete lifetime report from another chapter before any member data writes", async () => {
  const content = completeLifetimeHtml().replace("BNI_CONNECT_ACTIVE_CHAPTER=Fixture Chapter", "BNI_CONNECT_ACTIVE_CHAPTER=Other Chapter");
  expect(await (await submit(content)).json()).toMatchObject({ success: false });
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
});

it("never lowers a complete lifetime total when its end date is stale", async () => {
  tx.rawActivityData.findFirst.mockResolvedValue({ id: "existing-1", rawRowData: { lifetimeSponsorships: 9, sibling: true } });
  const stale = completeLifetimeHtml().replace(/<td>To:<\/td><td>[^<]+<\/td>/, '<td>To:</td><td>01/01/2001</td>');
  expect(await (await submit(stale)).json()).toMatchObject({ lifetimeConflicts: ["Person0001 Example"] });
  expect(tx.rawActivityData.updateMany.mock.calls.some(([args]) => args.data.rawRowData)).toBe(false);
});

it("reports the ambiguity even when conflicting groups leave no safe sponsors to import", async () => {
  const content = html("Fake Ambiguous").replace('</table>', '<tr id="__TOC_2"><td>Fake Ambiguous</td><td>2</td></tr></table>');
  const body = await (await submit(content)).json();
  expect(body).toMatchObject({ success: false, membersUpdated: 0 });
  expect(body.warnings).toContain("Ambiguous sponsor total: Fake Ambiguous");
  expect(tx.rawActivityData.updateMany).not.toHaveBeenCalled();
});
