import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { BniFetchHistory, BniReportType } from "@prisma/client";

vi.mock("../db/prisma", () => ({
  prisma: {
    bniCredential: { findUnique: vi.fn(), update: vi.fn() },
    bniFetchHistory: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    bniFetchJob: { findUnique: vi.fn() },
  },
}));
vi.mock("../config", () => ({
  config: {
    workerId: "s31-test-worker",
    api: { baseUrl: "http://localhost:35431", workerApiKey: "s31-test-key" },
    retry: { baseDelayMs: 60000, maxDelayMs: 900000, backoffMultiplier: 3 },
  },
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../queue/poller", async (original) => ({ ...(await original<typeof import("../queue/poller")>()), withClaimedJob: vi.fn(), completeJob: vi.fn(), rescheduleJob: vi.fn() }));
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import { prisma } from "../db/prisma";
import { loginToBniConnect, isSessionValid } from "../browser/bni-login";
import { downloadReport } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { processJob, handleJobResult } from "../queue/processor";
import { rescheduleJob, withClaimedJob, type ClaimedJob } from "../queue/poller";
import { mockClaimApi } from "./helpers/mock-claim-api";
import type { BrowserManager } from "../browser/manager";

type HistoryRow = Pick<BniFetchHistory, "id" | "reportType" | "success" | "startedAt" | "errorMessage" | "createdAt">;
let history: HistoryRow[];
let persistedData: Record<string, unknown>;
const fetchStub = vi.fn<typeof fetch>();
const browserManager = { getPage: vi.fn(async () => ({})) } as unknown as BrowserManager;

function makeJob(reportTypes: BniReportType[]): ClaimedJob {
  const at = new Date("2026-10-14T06:00:00Z");
  return capturedClaim({
    id: "s31-job", chapterId: "s31-chapter", reportTypes, reportMonth: "2026-10",
    priority: 100, status: "PROCESSING", attempts: 1, maxAttempts: 3, lastError: null,
    scheduledFor: at, startedAt: at, completedAt: null, lockedAt: at,
    lockedBy: "s31-test-worker", resultData: null, createdAt: at, updatedAt: at,
    triggeredBy: "s31-operator", triggerType: "MANUAL",
    chapter: {
      id: "s31-chapter", name: "Test Chapter", timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
    },
  });
}

function accepted(): Response {
  return new Response(JSON.stringify({ success: true, membersProcessed: 2, membersMatched: 2, refreshed: 2 }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(withClaimedJob).mockImplementation(async (job, build) => { const data = await build({ ...job, resultData: persistedData } as never, prisma as never); if (data.resultData) persistedData = data.resultData as Record<string, unknown>; });
  history = []; persistedData = {};
  vi.mocked<(...args: Parameters<typeof prisma.bniFetchJob.findUnique>) => Promise<Awaited<ReturnType<typeof prisma.bniFetchJob.findUnique>>>>(prisma.bniFetchJob.findUnique).mockImplementation(async () => ({ resultData: persistedData }) as never);
  vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
    id: "s31-credential", encryptedUsername: "dummy", encryptedPassword: "dummy",
    iv: "dummy", bniConnectChapterName: null,
  } as never);
  vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);
  vi.mocked(decryptCredentials).mockReturnValue({ username: "test-user", password: "test-password" });
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true });
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.mocked<(...args: Parameters<typeof prisma.bniFetchHistory.findMany>) => Promise<Awaited<ReturnType<typeof prisma.bniFetchHistory.findMany>>>>(prisma.bniFetchHistory.findMany).mockImplementation(async () => [...history].reverse() as never);
  vi.mocked<(...args: Parameters<typeof prisma.bniFetchHistory.create>) => Promise<Awaited<ReturnType<typeof prisma.bniFetchHistory.create>>>>(prisma.bniFetchHistory.create).mockImplementation(async ({ data }) => {
    const row: HistoryRow = {
      id: `history-${history.length + 1}`, reportType: data.reportType, success: data.success,
      startedAt: data.startedAt as Date ?? null, errorMessage: data.errorMessage ?? null,
      createdAt: new Date(Date.UTC(2026, 9, 14, 6, 0, history.length)),
    };
    history.push(row);
    return row as never;
  });
  vi.mocked<(...args: Parameters<typeof prisma.bniFetchHistory.update>) => Promise<Awaited<ReturnType<typeof prisma.bniFetchHistory.update>>>>(prisma.bniFetchHistory.update).mockImplementation(async ({ where, data }) => {
    const row = history.find((entry) => entry.id === where.id);
    if (!row) throw new Error("Unknown history row");
    Object.assign(row, data);
    return row as never;
  });
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => ({
    success: true, reportType, htmlContent: `<report type="${reportType}"/>`,
  }));
  vi.mocked(browserManager.getPage).mockResolvedValue({} as never);
  // Durable app acceptance is now required; a successful transport response alone is insufficient.
  fetchStub.mockImplementation(async (_url, init) => { const body = JSON.parse(init!.body as string); if (body.reportType) persistedData.bniWorkerSubmissionReceipts = { ...(persistedData.bniWorkerSubmissionReceipts as object), [body.reportType]: { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: body.reportType, response: { success: true }, alert: { chapterId: "s31-chapter", reportType: body.reportType } } } }; return accepted(); });
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => vi.unstubAllGlobals());

describe("processJob submit history on retry", () => {
  test.each(["HTTP rejection", "application rejection", "transport failure"])(
    "re-downloads after %s instead of skipping the successful scrape",
    async (failure) => {
      if (failure === "HTTP rejection") {
        fetchStub.mockResolvedValueOnce(new Response("report rejected", { status: 422 }));
      } else if (failure === "application rejection") {
        fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ success: false, errors: ["invalid report"] })));
      } else {
        fetchStub.mockRejectedValueOnce(new Error("submit unavailable"));
      }
      const job = makeJob(["PALMS"]);
      const first = await processJob(job, browserManager);
      expect(first.success).toBe(false);
      await handleJobResult(job, first);
      expect(rescheduleJob).toHaveBeenCalledWith(job, 60000, undefined, expect.any(Function));

      const retry = await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager);
      expect(retry.success).toBe(true);
      expect(downloadReport).toHaveBeenCalledTimes(2);
      expect(fetchStub).toHaveBeenCalledTimes(2);
      expect(history.at(-1)).toMatchObject({ reportType: "PALMS", success: true });
    },
  );

  test("records the rejection on both the report result and its history", async () => {
    fetchStub.mockResolvedValueOnce(new Response("report rejected", { status: 422 }));
    const result = await processJob(makeJob(["PALMS"]), browserManager);
    expect(result.results.get("PALMS")).toMatchObject({ success: false, error: "HTTP 422: report rejected" });
    expect(history.at(-1)).toMatchObject({ success: false, errorMessage: "HTTP 422: report rejected" });
  });

  test("preserves completed reports while re-downloading only the rejected report", async () => {
    fetchStub.mockImplementationOnce(async (_url, init) => { const body = JSON.parse(init!.body as string); persistedData.bniWorkerSubmissionReceipts = { [body.reportType]: { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: body.reportType, response: { success: true }, alert: { chapterId: "s31-chapter", reportType: body.reportType } } } }; return accepted(); });
    fetchStub.mockResolvedValueOnce(new Response("sponsor rejected", { status: 422 }));
    const job = makeJob(["SPONSOR", "PALMS"]);
    expect((await processJob(job, browserManager)).success).toBe(false);
    const retry = await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager);
    expect(retry.success).toBe(true);
    expect(vi.mocked(downloadReport).mock.calls.map((call) => call[1])).toEqual(["PALMS", "SPONSOR", "SPONSOR"]);
    expect(retry.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
  });

  test.each(["HTTP rejection", "application rejection", "transport failure"])("re-downloads both profile reports after combined %s", async (failure) => {
    if (failure === "HTTP rejection") {
      fetchStub.mockResolvedValueOnce(new Response("profile rejected", { status: 422 }));
    } else if (failure === "application rejection") {
      fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ success: false })));
    } else {
      fetchStub.mockRejectedValueOnce(new Error("submit unavailable"));
    }
    const job = makeJob(["MEMBER_TRAINING", "CHAPTER_ROSTER"]);
    expect((await processJob(job, browserManager)).success).toBe(false);
    expect((await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager)).success).toBe(true);
    expect(vi.mocked(downloadReport).mock.calls.map((call) => call[1])).toEqual([
      "CHAPTER_ROSTER", "MEMBER_TRAINING", "CHAPTER_ROSTER", "MEMBER_TRAINING",
    ]);
    expect(fetchStub).toHaveBeenCalledTimes(2);
    const [url, init] = fetchStub.mock.calls[1];
    expect(url).toBe("http://localhost:35431/api/internal/bni-fetch/submit-profile");
    expect(JSON.parse(init!.body as string)).toMatchObject({
      rosterHtml: '<report type="CHAPTER_ROSTER"/>', trainingHtml: '<report type="MEMBER_TRAINING"/>',
    });
  });

  test("marks each submitted profile report failed when the combined app response rejects it", async () => {
    fetchStub.mockResolvedValueOnce(new Response(JSON.stringify({ success: false })));
    const result = await processJob(makeJob(["CHAPTER_ROSTER", "MEMBER_TRAINING"]), browserManager);
    expect(result.success).toBe(false);
    expect(result.results.get("CHAPTER_ROSTER")?.success).toBe(false);
    expect(result.results.get("MEMBER_TRAINING")?.success).toBe(false);
    expect(history.map((row) => row.success)).toEqual([false, false]);
    expect(history.every((row) => Boolean(row.errorMessage))).toBe(true);
  });

  test.each(["first", "second"])("re-downloads rejected profiles when the %s history correction fails", async (failedRow) => {
    const updateHistory = vi.mocked(prisma.bniFetchHistory.update).getMockImplementation()!;
    const failedType = failedRow === "first" ? "CHAPTER_ROSTER" : "MEMBER_TRAINING";
    let correctionFailed = false;
    vi.mocked<(...args: Parameters<typeof prisma.bniFetchHistory.update>) => Promise<Awaited<ReturnType<typeof prisma.bniFetchHistory.update>>>>(prisma.bniFetchHistory.update).mockImplementation(async (args) => {
      // Target the rejected profile correction, independently of successful
      // reports now finalizing their own pending scrape histories first.
      if (!correctionFailed && args.data.success === false && args.where.reportType === failedType) {
        correctionFailed = true;
        throw new Error("history update unavailable");
      }
      return updateHistory(args);
    });
    fetchStub.mockImplementationOnce(async (_url, init) => { const body = JSON.parse(init!.body as string); persistedData.bniWorkerSubmissionReceipts = { [body.reportType]: { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: body.reportType, response: { success: true }, alert: { chapterId: "s31-chapter", reportType: body.reportType } } } }; return accepted(); });
    fetchStub.mockResolvedValueOnce(new Response("profile rejected", { status: 422 }));
    const job = makeJob(["PALMS", "CHAPTER_ROSTER", "MEMBER_TRAINING"]);

    const first = await processJob(job, browserManager);
    expect(first.success).toBe(false);
    expect(first.results.get("PALMS")?.success).toBe(true);
    expect(correctionFailed).toBe(true);
    expect(history.filter(row => row.reportType === failedType)).toHaveLength(2);
    for (const reportType of ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as const) {
      expect(first.results.get(reportType)).toMatchObject({ success: false, error: "HTTP 422: profile rejected" });
      expect(history.filter((row) => row.reportType === reportType).at(-1)).toMatchObject({
        success: false, errorMessage: "HTTP 422: profile rejected",
      });
    }

    const retry = await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager);
    expect(retry.success).toBe(true);
    expect(vi.mocked(downloadReport).mock.calls.map((call) => call[1])).toEqual([
      "PALMS", "CHAPTER_ROSTER", "MEMBER_TRAINING", "CHAPTER_ROSTER", "MEMBER_TRAINING",
    ]);
    expect(retry.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
    expect(fetchStub).toHaveBeenCalledTimes(3);
  });

  test("does not resubmit successful profile placeholders on retry", async () => {
    const job = makeJob(["CHAPTER_ROSTER", "MEMBER_TRAINING"]);
    expect((await processJob(job, browserManager)).success).toBe(true);
    expect((await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager)).success).toBe(true);
    expect(downloadReport).toHaveBeenCalledTimes(2);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  test("defers partial profiles and submits both fresh downloads together on retry", async () => {
    const job = makeJob(["CHAPTER_ROSTER", "MEMBER_TRAINING"]);
    vi.mocked(downloadReport).mockResolvedValueOnce({ success: true, reportType: "CHAPTER_ROSTER", htmlContent: "<roster/>" });
    vi.mocked(downloadReport).mockResolvedValueOnce({ success: false, reportType: "MEMBER_TRAINING", error: "training unavailable" });
    expect((await processJob(job, browserManager)).success).toBe(false);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(history.every(row => !row.success)).toBe(true);
    expect((await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager)).success).toBe(true);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchStub.mock.calls[0][1]!.body as string);
    expect(body.rosterHtml).toBe('<report type="CHAPTER_ROSTER"/>');
    expect(body.trainingHtml).toBe('<report type="MEMBER_TRAINING"/>');
    expect(vi.mocked(downloadReport).mock.calls.map((call) => call[1])).toEqual([
      "CHAPTER_ROSTER", "MEMBER_TRAINING", "CHAPTER_ROSTER", "MEMBER_TRAINING",
    ]);
  });

  test("does not submit either profile when a failed download includes partial HTML", async () => {
    vi.mocked(downloadReport).mockResolvedValueOnce({ success: true, reportType: "CHAPTER_ROSTER", htmlContent: "<roster/>" });
    vi.mocked(downloadReport).mockResolvedValueOnce({ success: false, reportType: "MEMBER_TRAINING", htmlContent: "<incomplete/>", error: "incomplete download" });
    const result = await processJob(makeJob(["CHAPTER_ROSTER", "MEMBER_TRAINING"]), browserManager);
    expect(result.success).toBe(false);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(result.results.get("CHAPTER_ROSTER")?.success).toBe(false);
    expect(history.every(row => !row.success)).toBe(true);
    expect(history.at(-1)?.success).toBe(false);
  });

  test.each(["returned failure", "thrown failure"])("retries a direct download %s without submitting it", async (failure) => {
    if (failure === "returned failure") {
      vi.mocked(downloadReport).mockResolvedValueOnce({ success: false, reportType: "PALMS", error: "download unavailable" });
    } else {
      vi.mocked(downloadReport).mockRejectedValueOnce(new Error("download unavailable"));
    }
    const job = makeJob(["PALMS"]);
    expect((await processJob(job, browserManager)).success).toBe(false);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(history.at(-1)).toMatchObject({ success: false, errorMessage: "download unavailable" });
    expect((await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager)).success).toBe(true);
    expect(downloadReport).toHaveBeenCalledTimes(2);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  test("retains terminal Slips Audit success with no HTML submission on retry", async () => {
    vi.mocked(downloadReport).mockResolvedValueOnce({
      success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: "2026-10-14",
    });
    const job = makeJob(["SLIPS_AUDIT"]);
    expect((await processJob(job, browserManager)).success).toBe(true);
    expect((await processJob(capturedClaim({ ...job, attempts: 2, lockedAt: new Date(job.claim.lockedAtMs + 1) }), browserManager)).success).toBe(true);
    expect(downloadReport).toHaveBeenCalledTimes(1);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  test("finalizes BniFetchHistory as success when non-strict Slips Audit finishes with NO_DRAFT", async () => {
    vi.mocked(downloadReport).mockResolvedValueOnce({
      success: true,
      reportType: "SLIPS_AUDIT",
      fileName: "slips-audit-2026-10-20-no-draft.html",
    });
    const job = makeJob(["SLIPS_AUDIT"]);
    expect((await processJob(job, browserManager)).success).toBe(true);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(history.at(-1)).toMatchObject({
      reportType: "SLIPS_AUDIT",
      success: true,
      errorMessage: null,
    });
  });
});
