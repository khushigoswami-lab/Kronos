// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import type { ClaimedJob } from "../../../../../../../worker/src/queue/poller";
import type { BrowserManager } from "../../../../../../../worker/src/browser/manager";

const { state, tx, db, retain, download } = vi.hoisted(() => {
  // The real route captures this key at import time. Own the fixture on both
  // sides of the worker/POST boundary, independent of the runner environment.
  vi.stubEnv("WORKER_API_KEY", "synthetic-s21-local-only");
  const state = {
    job: {} as Record<string, unknown>, history: [] as Record<string, unknown>[],
    members: [] as Record<string, unknown>[], captures: new Map<string, string>(),
    captureFails: false, loseClaimAtCas: false, expireInCapture: false,
  };
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    // Worker history publication now uses the real S31 tuple/lease fence.
    // Model its SQL I/O, retaining the actual poller implementation.
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const sql: Prisma.Sql = Array.isArray(args[0]) ? Prisma.sql(args[0] as unknown as TemplateStringsArray, ...args.slice(1)) : args[0] as Prisma.Sql;
      if (sql.text.includes('FOR UPDATE')) return [structuredClone(state.job)];
      const where = sql.text.split('WHERE')[1] ?? '';
      if (!where.includes('clock_timestamp()')) throw Error('Unmodeled worker claim SQL');
      const matches = ['id', 'lockedBy', 'lockedAt', 'attempts'].every(key => {
        const predicate = where.match(new RegExp('"' + key + '" = \\$(\\d+)'));
        if (!predicate) throw Error('Missing worker claim predicate ' + key);
        const actual = state.job[key], expected = sql.values[Number(predicate[1]) - 1];
        return actual instanceof Date && expected instanceof Date ? +actual === +expected : actual === expected;
      });
      if (!matches || state.job.status !== 'PROCESSING' || +(state.job.lockedAt as Date) <= Date.now() - 300000) return [];
      if (sql.text.trimStart().startsWith('UPDATE') && !sql.text.includes('SET "updatedAt" = clock_timestamp()')) throw Error('Unexpected worker mutation');
      return [{ id: state.job.id }];
    }),
    bniFetchJob: {
      findUnique: vi.fn(async () => structuredClone(state.job)),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(state.job, data)),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (state.loseClaimAtCas) state.job.attempts = Number(state.job.attempts) + 1;
        const matches = Object.entries(where).every(([key, value]) => value instanceof Date
          ? (state.job[key] as Date)?.getTime() === value.getTime() : state.job[key] === value);
        if (matches) Object.assign(state.job, data);
        return { count: matches ? 1 : 0 };
      }),
    },
    chapter: { findUnique: vi.fn(async () => ({ name: "Fixture Chapter" })) },
    member: { findMany: vi.fn(async () => [{ id: "member-1", firstName: "Person0001", lastName: "Example" }]) },
    rawActivityData: {
      findFirst: vi.fn(async () => state.members[0] ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        // Prisma serializes Decimal inputs at this persistence boundary.
        const row = { id: "monthly-1", ...JSON.parse(JSON.stringify(data)) }; state.members.push(row); return row;
      }),
      updateMany: vi.fn(async () => ({ count: 1 })), update: vi.fn(),
    },
    bniFetchHistory: {
      findMany: vi.fn(async () => [...state.history].reverse()),
      findFirst: vi.fn(async () => state.history.at(-1) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `history-${state.history.length + 1}`, createdAt: new Date(), ...data }; state.history.push(row); return row;
      }),
      update: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = state.history.find(row => Object.entries(where).every(([key, value]) => row[key] === value));
        if (!row) throw Error('Exact history identity mismatch'); Object.assign(row, data); return row;
      }),
    },
    bniCredential: { findUnique: vi.fn(async () => ({ id: "synthetic-credential" })), update: vi.fn(async () => ({})) },
  };
  const db = { ...tx, $transaction: vi.fn(async (apply: (value: typeof tx) => Promise<unknown>) => {
    const before = structuredClone({ job: state.job, history: state.history, members: state.members });
    try { return await apply(tx); }
    catch (error) { Object.assign(state, before); throw error; }
  }) };
  return { state, tx, db, retain: vi.fn(), download: vi.fn() };
});

// Only external I/O is injected. The processor, POST, parser and receipt/claim
// implementation below are production code, sharing one transactional store.
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("../../../../../../../worker/src/db/prisma", () => ({ prisma: db }));
vi.mock("@/lib/import/s2-1-sponsor-retention", () => ({ retainFailedSponsorHtml: retain }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn(async () => undefined), getRolling6Months: () => ["2026-10"] }));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn(async () => undefined) }));
vi.mock("../../../../../../../worker/src/config", () => ({ config: { workerId: "synthetic-worker", lockTimeoutMs: 300000, api: { workerApiKey: "synthetic-s21-local-only", baseUrl: "http://127.0.0.1:1" } } }));
vi.mock("../../../../../../../worker/src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../../../../../../../worker/src/browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../../../../../../../worker/src/browser/bni-login", () => ({ loginToBniConnect: vi.fn(async () => ({ success: true })), isSessionValid: vi.fn(async () => true) }));
vi.mock("../../../../../../../worker/src/browser/report-download", () => ({ downloadReport: download }));
vi.mock("../../../../../../../worker/src/crypto/credentials", () => ({ decryptCredentials: () => ({ username: "synthetic", password: "synthetic" }) }));

import { POST } from "../route";
import { processJob } from "../../../../../../../worker/src/queue/processor";
import { recalculateAllScores } from "@/lib/scoring/calculator";
import { withClaimedBniSubmission } from "@/lib/internal-bni-fetch-job-claim";

const valid = `<!-- SPONSOR REPORT --><!-- BNI_CONNECT_ACTIVE_CHAPTER=Fixture Chapter -->
<table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr>
<tr id="__TOC_1"><td>Person0001 Example</td><td>7</td></tr></table>`;
const wrong = `<html><body><h1>Wrong report from failed extraction</h1>${"synthetic diagnostic ".repeat(12)}</body></html>`;
const jobId = "11111111-1111-4111-8111-111111111111";
const browser = { getPage: async () => ({}) } as unknown as BrowserManager;
function claimJob() { return { ...structuredClone(state.job), claim: Object.freeze({ id: state.job.id, lockedBy: state.job.lockedBy,
  lockedAtMs: +(state.job.lockedAt as Date), attempts: state.job.attempts }),
  chapter: { name: "Fixture Chapter", meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" } } as unknown as ClaimedJob; }
function nextAttempt() { state.job.attempts = Number(state.job.attempts) + 1; state.job.lockedAt = new Date(); }
function dispatch(request?: RequestInit) {
  return POST(new NextRequest("http://127.0.0.1:1/api/internal/bni-fetch/submit", {
    method: request?.method, headers: request?.headers, body: request?.body,
  }));
}
async function post(htmlContent = valid, diagnosticOnly = false, overrides: Record<string, unknown> = {}) {
  return POST(new NextRequest("http://127.0.0.1:1/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": "synthetic-s21-local-only", "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType: "SPONSOR", workerId: "synthetic-worker", claim: claimJob().claim, reportMonth: "2026-10", htmlContent, diagnosticOnly, ...overrides }),
  }));
}
function receipts() { return (state.job.resultData as Record<string, Record<string, unknown>>).bniWorkerSubmissionReceipts; }
function realReceipt() { return receipts()?.SPONSOR as Record<string, unknown>; }
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, { job: { id: jobId, chapterId: "chapter-1", status: "PROCESSING", lockedBy: "synthetic-worker", lockedAt: new Date(), attempts: 1, maxAttempts: 3, reportTypes: ["SPONSOR"], reportMonth: "2026-10", triggerType: "MANUAL", triggeredBy: "BNI_WORKER", resultData: { untouched: { preserved: true } } }, history: [], members: [], captures: new Map(), captureFails: false, loseClaimAtCas: false, expireInCapture: false });
  retain.mockImplementation(async (_id: string, source: string) => {
    if (state.expireInCapture) vi.setSystemTime(Date.now() + 300001);
    if (state.captureFails) throw Error("synthetic filesystem unavailable");
    const sha256 = createHash("sha256").update(source).digest("hex");
    state.captures.set(sha256, source);
    return { status: "saved", captureId: `synthetic-${sha256}`, sha256, bytes: Buffer.byteLength(source), expiresAt: "2026-10-22T00:00:00.000Z" };
  });
  download.mockResolvedValue({ success: true, reportType: "SPONSOR", htmlContent: valid });
  vi.stubGlobal("fetch", vi.fn(async (_url: string, request: RequestInit) => dispatch(request)));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
afterAll(() => { vi.unstubAllEnvs(); });

describe("FIX5 actual processor + POST + claim/receipt three-attempt flow", () => {
  it("diagnoses attempt 1 separately, imports corrected HTML once on attempt 2, and reuses its real receipt on attempt 3", async () => {
    download.mockResolvedValueOnce({ success: false, reportType: "SPONSOR", rejectedSponsorHtml: wrong, error: "rejected extraction" });
    const first = await processJob(claimJob(), browser);
    expect.soft(first.success).toBe(false);
    expect.soft(receipts()?.SPONSOR).toBeUndefined();
    expect.soft(state.members).toHaveLength(0);
    expect.soft([...state.captures.values()]).toEqual([wrong]);
    nextAttempt();
    const second = await processJob(claimJob(), browser);
    expect.soft(second.success).toBe(true);
    expect.soft(state.members).toHaveLength(1);
    expect.soft(realReceipt()).toMatchObject({ v: 1, result: { success: true, response: { success: true, membersUpdated: 1 } } });
    nextAttempt();
    const third = await processJob(claimJob(), browser);
    console.info("FIX5_THREE_ATTEMPT_OBSERVATION", JSON.stringify({ first: first.success, second: second.success, third: third.success, members: state.members.length, captures: state.captures.size, receipt: realReceipt() }));
    expect.soft(third.success).toBe(true);
    expect.soft(download).toHaveBeenCalledTimes(2);
    expect.soft(tx.rawActivityData.create).toHaveBeenCalledTimes(1);
    expect.soft(recalculateAllScores).toHaveBeenCalledTimes(1);
    expect.soft(state.job.resultData).toMatchObject({ untouched: { preserved: true } });
    const sent = vi.mocked(fetch).mock.calls.map(([, request]) => JSON.parse(request!.body as string));
    expect.soft(sent).toEqual([expect.objectContaining({ htmlContent: wrong, diagnosticOnly: true }), expect.objectContaining({ htmlContent: valid })]);
  });

  it("a rejected real import and its later successful scrape history cannot cause false completion on the third attempt", async () => {
    // This is an ordinary failed import, deliberately still canonical-conflicting.
    expect((await post(wrong)).status).toBe(200);
    nextAttempt();
    expect((await processJob(claimJob(), browser)).success).toBe(false);
    nextAttempt();
    expect((await processJob(claimJob(), browser)).success).toBe(false);
    expect(download).toHaveBeenCalledTimes(2);
    expect(state.members).toHaveLength(0);
    expect(realReceipt()).toMatchObject({ result: { success: false } });
  });

  it("uses an actual accepted receipt after response loss, even when a newer diagnostic failure history exists", async () => {
    vi.mocked(fetch).mockImplementationOnce(async (_url, request) => {
      await dispatch(request);
      throw Error("synthetic response lost after commit");
    });
    expect((await processJob(claimJob(), browser)).success).toBe(false);
    expect(realReceipt()).toMatchObject({ result: { success: true } });
    state.history.push({ reportType: "SPONSOR", success: false });
    nextAttempt();
    expect((await processJob(claimJob(), browser)).success).toBe(true);
    expect(download).toHaveBeenCalledTimes(1);
    expect(tx.rawActivityData.create).toHaveBeenCalledTimes(1);
    state.job.status = "COMPLETED"; state.job.lockedAt = null; state.job.lockedBy = null;
    expect(await (await post()).json()).toMatchObject({ success: true, replayed: true });
    const changed = await post(valid.replace("<td>7</td>", "<td>8</td>"));
    expect(changed.status).toBe(409);
    expect((await changed.json()).error).toContain("different canonical payload");
    expect(tx.rawActivityData.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["missing", undefined], ["null", null], ["array", []], ["bad version", { v: 2, payloadHash: "a".repeat(64), result: { success: true } }],
    ["bad hash", { v: 1, payloadHash: "bad", result: { success: true } }],
    ["failed", { v: 1, payloadHash: "a".repeat(64), result: { success: false } }],
    ["string success", { v: 1, payloadHash: "a".repeat(64), result: { success: "true" } }],
    ["missing response", { v: 1, payloadHash: "a".repeat(64), result: { success: true } }],
    ["failed response", { v: 1, payloadHash: "a".repeat(64), result: { success: true, response: { success: false } } }],
    ["diagnostic success masquerading as import", { v: 1, payloadHash: "a".repeat(64), result: { success: true, recalculate: null, response: { success: true } } }],
    ["array response", { v: 1, payloadHash: "a".repeat(64), result: { success: true, recalculate: "SPONSOR", response: [] } }],
  ])("%s receipt never authorizes Sponsor skip from successful scrape history", async (_name, receipt) => {
    state.job.resultData = { bniWorkerSubmissionReceipts: { SPONSOR: receipt } };
    state.history.push({ reportType: "SPONSOR", success: true, startedAt: new Date() });
    download.mockResolvedValue({ success: false, reportType: "SPONSOR", error: "synthetic download failure" });
    expect((await processJob(claimJob(), browser)).success).toBe(false);
    expect(download).toHaveBeenCalledTimes(1);
    expect(state.members).toHaveLength(0);
  });

  it("does not trust an old claimed-job snapshot when the persisted receipt is absent", async () => {
    await post();
    const snapshot = claimJob();
    state.job.resultData = null;
    download.mockResolvedValue({ success: false, reportType: "SPONSOR", error: "failed" });
    expect((await processJob(snapshot, browser)).success).toBe(false);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it.each(["missing counters", "negative updates", "wrong report", "foreign chapter"])("a persisted success with %s is malformed and cannot skip Sponsor", async (kind) => {
    await post();
    const result = realReceipt().result as Record<string, unknown>;
    const response = result.response as Record<string, unknown>;
    const alert = result.alert as Record<string, unknown>;
    if (kind === "missing counters") delete response.sponsorsProcessed;
    if (kind === "negative updates") response.membersUpdated = -1;
    if (kind === "wrong report") alert.reportType = "PALMS";
    if (kind === "foreign chapter") alert.chapterId = "foreign-chapter";
    download.mockResolvedValue({ success: false, reportType: "SPONSOR", error: "synthetic download failure" });
    expect((await processJob(claimJob(), browser)).success).toBe(false);
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe("FIX5 diagnostic capture claim and bounded idempotency", () => {
  it("duplicates remain one capture, history and separate receipt, including a new live attempt", async () => {
    const initial = await (await post(wrong, true)).json();
    expect(initial).toMatchObject({ success: false, replayed: false });
    for (let index = 0; index < 4; index++) expect(await (await post(wrong, true)).json()).toMatchObject({ success: false, replayed: true });
    nextAttempt();
    expect(await (await post(wrong, true)).json()).toMatchObject({ success: false, replayed: true });
    expect(retain).toHaveBeenCalledTimes(1);
    expect(state.history).toHaveLength(1);
    expect(receipts()?.SPONSOR).toBeUndefined();
    expect(tx.rawActivityData.create).not.toHaveBeenCalled();
    const changed = await post(wrong + "<!-- different diagnostic -->", true);
    expect(changed.status).toBe(409);
    expect(retain).toHaveBeenCalledTimes(1);
    expect((await post()).status).toBe(200);
    expect(state.members).toHaveLength(1);
  });

  it("diagnostics after an accepted import preserve the import receipt byte-for-byte", async () => {
    await post();
    const accepted = JSON.stringify(realReceipt());
    expect(await (await post(wrong, true)).json()).toMatchObject({ success: false, replayed: false });
    expect(JSON.stringify(realReceipt())).toBe(accepted);
    expect((await processJob(claimJob(), browser)).success).toBe(true);
    expect(download).not.toHaveBeenCalled();
    expect(tx.rawActivityData.create).toHaveBeenCalledTimes(1);
  });

  it.each(["foreign", "stale", "pending", "completed", "unauthorized report"])("%s claim denies new diagnostics and existing diagnostic replay before capture or writes", async (kind) => {
    await post(wrong, true);
    const accepted = structuredClone(state.job.resultData);
    if (kind === "foreign") state.job.lockedBy = "other-worker";
    if (kind === "stale") state.job.lockedAt = new Date(Date.now() - 300001);
    if (kind === "pending") state.job.status = "PENDING";
    if (kind === "completed") { state.job.status = "COMPLETED"; state.job.lockedAt = null; }
    if (kind === "unauthorized report") state.job.reportTypes = ["PALMS"];
    expect((await post(wrong, true)).status).toBe(409);
    state.job.resultData = { untouched: { preserved: true } };
    expect((await post(wrong, true)).status).toBe(409);
    expect(retain).toHaveBeenCalledTimes(1);
    expect(state.history).toHaveLength(1);
    expect(accepted).toMatchObject({ untouched: { preserved: true } });
  });

  it("revalidates lease expiry after capture and rolls back diagnostic receipt/history", async () => {
    vi.useFakeTimers(); state.expireInCapture = true;
    expect((await post(wrong, true)).status).toBe(409);
    expect(state.history).toHaveLength(0);
    expect(receipts()?.SPONSOR).toBeUndefined();
    expect(state.job.resultData).toEqual({ untouched: { preserved: true } });
  });

  it("final compare-and-set binds owner, lease and attempt and rejects a claim change", async () => {
    state.loseClaimAtCas = true;
    expect((await post(wrong, true)).status).toBe(409);
    expect(tx.bniFetchJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: jobId, status: "PROCESSING", lockedBy: "synthetic-worker", lockedAt: expect.any(Date), attempts: 1 } }));
    expect(state.history).toHaveLength(0);
    expect(state.job.resultData).toEqual({ untouched: { preserved: true } });
  });

  it("filesystem capture failure is bounded and never consumes an import receipt", async () => {
    state.captureFails = true;
    expect((await post(wrong, true)).status).toBe(200);
    expect(await (await post(wrong, true)).json()).toMatchObject({ replayed: true, success: false });
    expect(retain).toHaveBeenCalledTimes(1);
    expect(state.captures.size).toBe(0);
    expect(state.history[0]).toMatchObject({ metadata: { failedSponsorPayload: { status: "unavailable" }, diagnosticOnly: true } });
    expect(receipts()?.SPONSOR).toBeUndefined();
    expect(await (await post()).json()).toMatchObject({ success: true, replayed: false });
  });

  it.each([{ namespace: null }, { namespace: [] }, { namespace: "malformed" }])("rejects malformed diagnostic namespace $namespace without overwriting it", async ({ namespace }) => {
    state.job.resultData = { bniWorkerSponsorDiagnosticReceipts: namespace };
    expect((await post(wrong, true)).status).toBe(409);
    expect(retain).not.toHaveBeenCalled();
    expect(state.job.resultData).toEqual({ bniWorkerSponsorDiagnosticReceipts: namespace });
  });

  it.each([
    { bad: null }, { bad: [] }, { bad: { v: 2, payloadHash: "hash", result: {} } },
    { bad: { v: 1, payloadHash: 3, result: {} } }, { bad: { v: 1, payloadHash: "hash", result: [] } },
  ])("rejects malformed diagnostic receipt $bad without capturing", async ({ bad }) => {
    state.job.resultData = { bniWorkerSponsorDiagnosticReceipts: { SPONSOR: bad } };
    expect((await post(wrong, true)).status).toBe(409);
    expect(retain).not.toHaveBeenCalled();
  });

  it.each([{ resultData: [] }, { resultData: "malformed" }])("refuses non-object resultData $resultData", async ({ resultData }) => {
    state.job.resultData = resultData;
    expect((await post(wrong, true)).status).toBe(409);
    expect(retain).not.toHaveBeenCalled();
  });

  it("diagnostic mode cannot grant another report mutation or change chapter authority", async () => {
    const apply = vi.fn(async () => ({ success: false }));
    await expect(withClaimedBniSubmission({ jobId, workerId: "synthetic-worker", reportType: "PALMS", expectedReportTypes: ["PALMS"], payload: {}, sponsorDiagnosticOnly: true }, apply)).rejects.toMatchObject({ status: 409 });
    await expect(withClaimedBniSubmission({ jobId, workerId: "synthetic-worker", reportType: "SPONSOR", expectedReportTypes: [], payload: {}, sponsorDiagnosticOnly: true }, apply)).rejects.toMatchObject({ status: 409 });
    await expect(withClaimedBniSubmission({ jobId, workerId: "synthetic-worker", reportType: "SPONSOR", expectedReportTypes: ["SPONSOR"], requestedChapterId: "foreign-chapter", payload: {}, sponsorDiagnosticOnly: true }, apply)).rejects.toMatchObject({ status: 409 });
    expect(apply).not.toHaveBeenCalled();
  });

  it("authentication, schema and month mismatches cannot capture diagnostic HTML", async () => {
    const unauthorized = await POST(new NextRequest("http://127.0.0.1:1/api/internal/bni-fetch/submit", { method: "POST", body: "{}" }));
    expect(unauthorized.status).toBe(401);
    expect((await post(wrong, true, { reportType: "PALMS" })).status).toBe(400);
    expect((await post(wrong, true, { reportMonth: "2026-09" })).status).toBe(409);
    expect(retain).not.toHaveBeenCalled();
    expect(state.history).toHaveLength(0);
  });
});
