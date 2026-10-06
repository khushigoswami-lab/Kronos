// @vitest-environment node
//
// R&T lock (T1) — what processJob does differently for an RT_LOCK job:
//   1. Slips Audit is read in STRICT mode for exactly the lock's meeting (the
//      meeting date persisted on the job is passed as downloadReport's 4th argument);
//   2. what the Slips Audit step read (rtLock.slipsMeetingDate / slipsOutcome) is
//      persisted straight away, so a retry that skips the report ("already
//      fetched") still has the proof and the job can become the effective lock;
//   3. nothing else changes for other jobs.
import { vi, describe, test, expect, beforeEach } from "vitest";

vi.mock("../db/prisma", () => ({
  prisma: {
    bniCredential: { findUnique: vi.fn(), update: vi.fn() },
    bniFetchHistory: { findMany: vi.fn(), create: vi.fn() },
    bniFetchJob: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../queue/poller", () => ({ completeJob: vi.fn(), rescheduleJob: vi.fn() }));
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import type { BniReportType } from "@prisma/client";
import { config } from "../config";
import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import { loginToBniConnect, isSessionValid } from "../browser/bni-login";
import { downloadReport } from "../browser/report-download";
import type { DownloadResult } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { processJob } from "../queue/processor";
import type { ClaimedJob } from "../queue/poller";
import type { BrowserManager } from "../browser/manager";

const M = "2026-10-07";
const browserManager = { getPage: vi.fn(async () => ({})) } as unknown as BrowserManager;

function makeJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
    id: "lock-1",
    chapterId: "chapter-1",
    reportTypes: ["PALMS", "SLIPS_AUDIT"],
    reportMonth: "2026-10",
    priority: 1000,
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: new Date("2026-10-06T16:00:00Z"),
    startedAt: new Date("2026-10-06T16:00:05Z"),
    completedAt: null,
    lockedAt: new Date("2026-10-06T16:00:05Z"),
    lockedBy: config.workerId,
    resultData: { rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 } },
    createdAt: new Date("2026-10-06T16:00:00Z"),
    updatedAt: new Date("2026-10-06T16:00:00Z"),
    triggeredBy: "SYSTEM",
    triggerType: "RT_LOCK",
    chapter: {
      id: "chapter-1",
      name: "Kronos",
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    },
    ...overrides,
  } as ClaimedJob;
}

const palmsOk: DownloadResult = { success: true, reportType: "PALMS", htmlContent: "<palms/>" };
const slipsImported: DownloadResult = {
  success: true,
  reportType: "SLIPS_AUDIT",
  htmlContent: "<slips/>",
  slipsOutcome: "IMPORTED",
  slipsMeetingDate: M,
};

function downloads(byType: Partial<Record<BniReportType, DownloadResult>>) {
  vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => byType[reportType as BniReportType] ?? { success: false, reportType: reportType as BniReportType, error: "not mocked" });
}

beforeEach(() => {
  vi.clearAllMocks();
  config.api.workerApiKey = "test-key";
  vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
    id: "cred-1",
    encryptedUsername: "u",
    encryptedPassword: "p",
    iv: "i",
    bniConnectChapterName: null,
  } as never);
  vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);
  vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.bniFetchHistory.create).mockResolvedValue({} as never);
  vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 } } } as never);
  vi.mocked(prisma.bniFetchJob.updateMany).mockResolvedValue({ count: 1 } as never);
  vi.mocked(decryptCredentials).mockReturnValue({ username: "user", password: "pw" } as never);
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true } as never);
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, membersProcessed: 3, membersMatched: 3 }) })),
  );
  downloads({ PALMS: palmsOk, SLIPS_AUDIT: slipsImported });
});

type UpdateManyArgs = {
  where: Record<string, unknown>;
  data: {
    resultData: {
      rtLock?: Record<string, unknown>;
      bniWorkerSubmissionReceipts?: { PALMS?: { result?: { success?: boolean } } };
    };
  };
};

function slipsDownloadCall() {
  return vi.mocked(downloadReport).mock.calls.find((c) => c[1] === "SLIPS_AUDIT");
}

describe("processJob — strict Slips Audit target", () => {
  test("an RT_LOCK job reads Slips Audit for exactly the meeting recorded on the job", async () => {
    await processJob(makeJob(), browserManager);

    // downloadReport(page, reportType, reportMonth, meetingDate, meetingDay, chapterName)
    expect(slipsDownloadCall()?.[3]).toBe(M);
    expect(slipsDownloadCall()?.[4]).toBe("WEDNESDAY");
  });

  test("other report types in the lock are not given a meeting date", async () => {
    await processJob(makeJob(), browserManager);

    const palms = vi.mocked(downloadReport).mock.calls.find((c) => c[1] === "PALMS");
    expect(palms?.[3]).toBeNull();
  });

  test.each(["MANUAL", "SCHEDULED", "T1_EVENING_ANCHOR"])("a %s job keeps today's non-strict Slips Audit download", async (triggerType) => {
    await processJob(makeJob({ triggerType, resultData: null }), browserManager);

    expect(slipsDownloadCall()?.[3]).toBeNull();
  });

  test("an RT_LOCK job whose marker has no valid meeting date falls back to non-strict (and cannot become the lock)", async () => {
    await processJob(makeJob({ resultData: { rtLock: { v: 1 } } }), browserManager);

    expect(slipsDownloadCall()?.[3]).toBeNull();
  });

  test("the downloaded Slips Audit proof is returned to the caller untouched", async () => {
    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(true);
    expect(out.results.get("SLIPS_AUDIT")).toMatchObject({ slipsOutcome: "IMPORTED", slipsMeetingDate: M });
  });
});

describe("processJob — persisting what Slips Audit read", () => {
  test("stamps rtLock right after the download, before the submit, keeping everything else on the row", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: {
        rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 },
        bniWorkerSubmissionReceipts: { PALMS: { v: 1, payloadHash: "p", result: { success: true } } },
      },
    } as never);

    await processJob(makeJob(), browserManager);

    expect(prisma.bniFetchJob.updateMany).toHaveBeenCalledTimes(1);
    const call = vi.mocked(prisma.bniFetchJob.updateMany).mock.calls[0][0] as UpdateManyArgs;
    // only while this worker still owns the claim
    expect(call.where).toEqual({ id: "lock-1", lockedBy: config.workerId, status: "PROCESSING" });
    expect(call.data.resultData.rtLock).toMatchObject({ meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(call.data.resultData.bniWorkerSubmissionReceipts?.PALMS?.result?.success).toBe(true);

    // ordered before the Slips Audit submit (second fetch: PALMS submits first)
    const stampOrder = vi.mocked(prisma.bniFetchJob.updateMany).mock.invocationCallOrder[0];
    const fetchOrders = vi.mocked(globalThis.fetch).mock.invocationCallOrder;
    expect(fetchOrders).toHaveLength(2);
    expect(stampOrder).toBeGreaterThan(fetchOrders[0]);
    expect(stampOrder).toBeLessThan(fetchOrders[1]);
  });

  test("a MEETING_COMPLETE outcome is persisted too, though nothing is submitted for it", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M } });

    await processJob(makeJob(), browserManager);

    const call = vi.mocked(prisma.bniFetchJob.updateMany).mock.calls[0][0] as UpdateManyArgs;
    expect(call.data.resultData.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE" });
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1); // PALMS only
  });

  test("a failed Slips Audit download persists nothing", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: false, reportType: "SLIPS_AUDIT", error: "Slips Audit: no row for 07/10/2026 (rows: none)" } });

    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(false);
    expect(prisma.bniFetchJob.updateMany).not.toHaveBeenCalled();
  });

  test("a retry that skips Slips Audit as already fetched does not touch the persisted stamp", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([{ reportType: "SLIPS_AUDIT", success: true }] as never);

    const out = await processJob(makeJob({ attempts: 2 }), browserManager);

    expect(vi.mocked(downloadReport).mock.calls.some((c) => c[1] === "SLIPS_AUDIT")).toBe(false);
    expect(prisma.bniFetchJob.updateMany).not.toHaveBeenCalled();
    expect(out.results.get("SLIPS_AUDIT")?.htmlContent).toBe("(already fetched)");
  });

  test("jobs that are not locks never write an rtLock stamp", async () => {
    await processJob(makeJob({ triggerType: "MANUAL", resultData: null }), browserManager);

    expect(prisma.bniFetchJob.updateMany).not.toHaveBeenCalled();
  });

  test("a failure to persist the stamp is logged and does not fail the job or stop the submit", async () => {
    vi.mocked(prisma.bniFetchJob.updateMany).mockRejectedValue(new Error("db down"));

    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(true);
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith("Could not persist the RT lock Slips Audit stamp", expect.objectContaining({ jobId: "lock-1", error: "db down" }));
  });

  test("if the claim was lost (no row updated) it is logged but the attempt carries on", async () => {
    vi.mocked(prisma.bniFetchJob.updateMany).mockResolvedValue({ count: 0 } as never);

    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith("RT lock Slips Audit stamp not persisted: the job is no longer claimed by this worker", expect.objectContaining({ jobId: "lock-1" }));
  });
});

// T3: a job the claim filter marked as able to become the lock (job.rtLockTarget, set only inside the
// window when no effective lock exists) reads Slips Audit strictly for that meeting too, and keeps what
// it read on the row so a retry that skips the report still has the proof.
describe("processJob — promotion candidates (T3)", () => {
  const candidate = (overrides: Partial<ClaimedJob> = {}) =>
    makeJob({
      id: "manual-1",
      triggerType: "MANUAL",
      resultData: null,
      reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"],
      rtLockTarget: M,
      ...overrides,
    });

  test("a candidate reads Slips Audit for exactly the target meeting (strict), and PALMS as usual", async () => {
    await processJob(candidate(), browserManager);

    expect(slipsDownloadCall()?.[3]).toBe(M);
    expect(vi.mocked(downloadReport).mock.calls.find((c) => c[1] === "PALMS")?.[3]).toBeNull();
  });

  test("without a target a MANUAL job keeps today's non-strict download", async () => {
    await processJob(candidate({ rtLockTarget: undefined }), browserManager);

    expect(slipsDownloadCall()?.[3]).toBeNull();
  });

  test("an RT_LOCK job's own meeting wins over a target", async () => {
    await processJob(makeJob({ rtLockTarget: "2026-10-14" }), browserManager);

    expect(slipsDownloadCall()?.[3]).toBe(M);
  });

  test("the candidate persists a partial stamp (no meetingDate yet, so it is not a lock row) right after the download, keeping the receipts", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { bniWorkerSubmissionReceipts: { PALMS: { v: 1, payloadHash: "p", result: { success: true } } } },
    } as never);

    await processJob(candidate(), browserManager);

    expect(prisma.bniFetchJob.updateMany).toHaveBeenCalledTimes(1);
    const call = vi.mocked(prisma.bniFetchJob.updateMany).mock.calls[0][0] as UpdateManyArgs;
    expect(call.where).toEqual({ id: "manual-1", lockedBy: config.workerId, status: "PROCESSING" });
    expect(call.data.resultData.rtLock).toEqual({ v: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(call.data.resultData.rtLock?.meetingDate).toBeUndefined();
    expect(call.data.resultData.bniWorkerSubmissionReceipts?.PALMS?.result?.success).toBe(true);
  });

  test("an earlier attempt's partial stamp on the candidate is overwritten by this attempt's (it never gains a meetingDate here)", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { rtLock: { v: 1, slipsMeetingDate: "2026-09-30", slipsOutcome: "IMPORTED" } },
    } as never);

    await processJob(candidate(), browserManager);

    const call = vi.mocked(prisma.bniFetchJob.updateMany).mock.calls[0][0] as UpdateManyArgs;
    expect(call.data.resultData.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
  });

  test("a candidate whose Slips Audit read failed persists nothing", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: false, reportType: "SLIPS_AUDIT", error: "Slips Audit: no row for 07/10/2026 (rows: none)" } });

    await processJob(candidate(), browserManager);

    expect(prisma.bniFetchJob.updateMany).not.toHaveBeenCalled();
  });
});
