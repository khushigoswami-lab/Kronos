import { capturedClaim } from "./helpers/fake-job-db";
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
    bniFetchHistory: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    bniFetchJob: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../queue/poller", async () => {
  const { prisma } = await import("../db/prisma");
  return (await import("./helpers/mock-claim-api")).mockClaimApi(prisma);
});
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import type { BniReportType } from "@prisma/client";
import { config } from "../config";
import * as pollerMock from "../queue/poller";
const claimWrites = (pollerMock as unknown as ReturnType<typeof import("./helpers/mock-claim-api").mockClaimApi>).writes;

import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import { loginToBniConnect, isSessionValid } from "../browser/bni-login";
import { downloadReport } from "../browser/report-download";
import type { DownloadResult } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { processJob } from "../queue/processor";
import type { ClaimedJob } from "../queue/poller";
import type { BrowserManager } from "../browser/manager";

// Retry fixtures must include the app's durable accepted-import envelope.
function acceptedReceipt(type: string) { return { v: 1, payloadHash: 'a'.repeat(64), result: { success: true, recalculate: type, response: { success: true }, alert: { chapterId: 'chapter-1', reportType: type } } }; }

const M = "2026-10-07";
const browserManager = { getPage: vi.fn(async () => ({})) } as unknown as BrowserManager;

function makeJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return capturedClaim({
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
  } as ClaimedJob);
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
  vi.mocked(prisma.bniFetchHistory.create).mockResolvedValue({ id: "scrape-history" } as never);
  vi.mocked(prisma.bniFetchHistory.update).mockResolvedValue({} as never);
  vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 } } } as never);
  claimWrites.mockImplementation(async () => {});
  vi.mocked(decryptCredentials).mockReturnValue({ username: "user", password: "pw" } as never);
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true } as never);
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, membersProcessed: 3, membersMatched: 3 }) })),
  );
  downloads({ PALMS: palmsOk, SLIPS_AUDIT: slipsImported });
});

type ClaimWriteArgs = {
  claim: ClaimedJob["claim"];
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
    // First read (start of the attempt): nothing submitted yet. Later reads (the stamp): the receipt of
    // this attempt's own PALMS submit is there.
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValueOnce({ resultData: { rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 } } } as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValueOnce({ resultData: { rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 } } } as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: {
        rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1 },
        bniWorkerSubmissionReceipts: { PALMS: { v: 1, payloadHash: "p", result: { success: true } } },
      },
    } as never);

    await processJob(makeJob(), browserManager);

    expect(claimWrites).toHaveBeenCalledTimes(1);
    const call = vi.mocked(claimWrites).mock.calls[0][0] as ClaimWriteArgs;
    // only while this worker still owns the claim
    expect(call.claim).toEqual({ id: "lock-1", lockedBy: config.workerId, lockedAtMs: +new Date("2026-10-06T16:00:05Z"), attempts: 1 });
    expect(call.data.resultData.rtLock).toMatchObject({ meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(call.data.resultData.bniWorkerSubmissionReceipts?.PALMS?.result?.success).toBe(true);

    // ordered before the Slips Audit submit (second fetch: PALMS submits first)
    const stampOrder = vi.mocked(claimWrites).mock.invocationCallOrder[0];
    const fetchOrders = vi.mocked(globalThis.fetch).mock.invocationCallOrder;
    expect(fetchOrders).toHaveLength(2);
    expect(stampOrder).toBeGreaterThan(fetchOrders[0]);
    expect(stampOrder).toBeLessThan(fetchOrders[1]);
  });

  test("a MEETING_COMPLETE outcome is persisted too, though nothing is submitted for it", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M } });

    await processJob(makeJob(), browserManager);

    const call = vi.mocked(claimWrites).mock.calls[0][0] as ClaimWriteArgs;
    expect(call.data.resultData.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE" });
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1); // PALMS only
  });

  test("a failed Slips Audit download persists nothing", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: false, reportType: "SLIPS_AUDIT", error: "Slips Audit: no row for 07/10/2026 (rows: none)" } });

    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(false);
    expect(claimWrites).not.toHaveBeenCalled();
  });

  test("a retry that skips Slips Audit as already fetched does not touch the persisted stamp", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: 'LOCK' }, bniWorkerSubmissionReceipts: { SLIPS_AUDIT: acceptedReceipt('SLIPS_AUDIT') } } } as never);
    // the earlier read began after the cutoff (16:00:00Z), so it may be carried over
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([{ reportType: "SLIPS_AUDIT", success: true, startedAt: new Date("2026-10-06T16:00:30Z") }] as never);

    const out = await processJob(makeJob({ attempts: 2 }), browserManager);

    expect(vi.mocked(downloadReport).mock.calls.some((c) => c[1] === "SLIPS_AUDIT")).toBe(false);
    expect(claimWrites).not.toHaveBeenCalled();
    expect(out.results.get("SLIPS_AUDIT")?.htmlContent).toBe("(already fetched)");
    // the placeholder says when that earlier read began, so promotion can tell it is not from before the cutoff
    expect(out.results.get("SLIPS_AUDIT")?.priorFetchStartedAt).toEqual(new Date("2026-10-06T16:00:30Z"));
  });

  test("jobs that are not locks never write an rtLock stamp", async () => {
    await processJob(makeJob({ triggerType: "MANUAL", resultData: null }), browserManager);

    expect(claimWrites).not.toHaveBeenCalled();
  });

  test("an IMPORTED stamp persistence failure is logged and prevents Slips submit and successful history", async () => {
    vi.mocked(claimWrites).mockRejectedValue(new Error("db down"));

    const out = await processJob(makeJob(), browserManager);

    expect(out.success).toBe(false);
    expect(out.results.get("SLIPS_AUDIT")).toMatchObject({ success: false, error: expect.stringContaining("stamp was not persisted") });
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1); // PALMS only
    expect(vi.mocked(prisma.bniFetchHistory.update)).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ reportType: "SLIPS_AUDIT" }),
      data: expect.objectContaining({ success: false }),
    }));
    expect(logger.warn).toHaveBeenCalledWith("Could not persist the RT lock Slips Audit stamp", expect.objectContaining({ jobId: "lock-1", error: "db down" }));
  });

  test("if the claim was lost the attempt stops before Slips Audit submit", async () => {
    claimWrites.mockRejectedValue(new pollerMock.LostClaimError("lock-1"));
    await expect(processJob(makeJob(), browserManager)).rejects.toMatchObject({name:"LostClaimError"});
    expect(globalThis.fetch).toHaveBeenCalledTimes(1); // PALMS precedes stamp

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
    // Sponsor eligibility and the start-of-attempt discard see nothing submitted yet. Later reads (the stamp): this attempt's
    // own PALMS receipt is there.
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValueOnce({ resultData: null } as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValueOnce({ resultData: null } as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { bniWorkerSubmissionReceipts: { PALMS: { v: 1, payloadHash: "p", result: { success: true } } } },
    } as never);

    await processJob(candidate(), browserManager);

    expect(claimWrites).toHaveBeenCalledTimes(1);
    const call = vi.mocked(claimWrites).mock.calls[0][0] as ClaimWriteArgs;
    expect(call.claim).toEqual({ id: "manual-1", lockedBy: config.workerId, lockedAtMs: +new Date("2026-10-06T16:00:05Z"), attempts: 1 });
    expect(call.data.resultData.rtLock).toEqual({ v: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(call.data.resultData.rtLock?.meetingDate).toBeUndefined();
    expect(call.data.resultData.bniWorkerSubmissionReceipts?.PALMS?.result?.success).toBe(true);
  });

  test("an earlier attempt's partial stamp on the candidate is overwritten by this attempt's (it never gains a meetingDate here)", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { rtLock: { v: 1, slipsMeetingDate: "2026-09-30", slipsOutcome: "IMPORTED" } },
    } as never);

    await processJob(candidate(), browserManager);

    const call = vi.mocked(claimWrites).mock.calls[0][0] as ClaimWriteArgs;
    expect(call.data.resultData.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
  });

  test("a candidate whose Slips Audit read failed persists nothing", async () => {
    downloads({ PALMS: palmsOk, SLIPS_AUDIT: { success: false, reportType: "SLIPS_AUDIT", error: "Slips Audit: no row for 07/10/2026 (rows: none)" } });

    await processJob(candidate(), browserManager);

    expect(claimWrites).not.toHaveBeenCalled();
  });
});

// Review finding: "Promotion can lock PALMS data fetched BEFORE the cutoff, because the retry-skip
// defeats the lockedAt guard." A job that reads under a lock target (the RT_LOCK job, or a promotion
// candidate claimed inside the window with no lock) must never carry a PALMS / SLIPS_AUDIT read from
// before the cutoff over as "already fetched": it re-reads them after the cutoff. The import receipt of
// the earlier read goes with it, otherwise the new payload would hit the app's "different canonical
// payload" 409, or (worse) the old receipt would later be counted as proof of the new read.
describe("processJob - a read from before the cutoff is not carried over to a lock-target job", () => {
  const CUTOFF = "2026-10-06T16:00:00.000Z";
  const candidate = (overrides: Partial<ClaimedJob> = {}) =>
    makeJob({
      id: "manual-1",
      triggerType: "MANUAL",
      resultData: null,
      reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"],
      lockedAt: new Date("2026-10-06T16:40:00Z"),
      rtLockTarget: M,
      ...overrides,
    });
  const rowAt = (reportType: string, success: boolean, startedAt: string | null) =>
    ({ reportType, success, startedAt: startedAt === null ? null : new Date(startedAt) });
  const oldReceipt = (hash: string) => ({ ...acceptedReceipt(hash === 'sponsor' ? 'SPONSOR' : 'PALMS') });
  const downloaded = (type: string) => vi.mocked(downloadReport).mock.calls.some((c) => c[1] === type);
  const claimWriteCalls = () => vi.mocked(claimWrites).mock.calls.map((c) => c[0] as ClaimWriteArgs);
  const receiptsWritten = (call: ClaimWriteArgs) =>
    // A stamp preserves receipts verbatim; detect only a receipt-discard write.
    (call.data.resultData as { bniWorkerSubmissionReceipts?: unknown }).bniWorkerSubmissionReceipts !== undefined && !call.data.resultData.rtLock?.slipsMeetingDate;

  beforeEach(() => {
    // every type of the candidate downloads fine, so a failed run can only come from the lock logic
    downloads({
      PALMS: palmsOk,
      SPONSOR: { success: true, reportType: "SPONSOR", htmlContent: "<sponsor/>" },
      SLIPS_AUDIT: slipsImported,
      VISITOR: { success: true, reportType: "VISITOR", htmlContent: "<visitor/>" },
    });
  });

  // The scenario of the finding, step (3): the 21:00 IST job's PALMS read (history success + receipt) and
  // a failed Slips Audit; the retry is claimed at 16:40Z.
  function givenPalmsReadAt2100Ist() {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
      rowAt("SLIPS_AUDIT", false, "2026-10-06T15:30:40Z"),
      rowAt("PALMS", true, "2026-10-06T15:30:05Z"),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: {
        bniWorkerSubmissionReceipts: { PALMS: oldReceipt("old-palms"), SPONSOR: oldReceipt("sponsor") },
        keepMe: { x: 1 },
      },
    } as never);
  }

  test("PALMS read at 15:30Z (21:00 IST) is re-read at 16:40Z instead of being skipped as already fetched", async () => {
    givenPalmsReadAt2100Ist();

    const out = await processJob(candidate({ attempts: 2 }), browserManager);

    expect(out.success).toBe(true);
    expect(downloaded("PALMS")).toBe(true);
    expect(out.results.get("PALMS")?.htmlContent).toBe("<palms/>"); // the fresh download, not the placeholder
    expect(out.results.get("PALMS")?.priorFetchStartedAt).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("before the cutoff"),
      expect.objectContaining({ jobId: "manual-1", cutoffAt: CUTOFF, reportTypes: ["PALMS"] }),
    );
  });

  test("the earlier PALMS receipt is discarded before the re-read: only that receipt, only while this worker owns the claim, before any download", async () => {
    givenPalmsReadAt2100Ist();

    await processJob(candidate({ attempts: 2 }), browserManager);

    const discard = claimWriteCalls()[0];
    expect(discard.claim).toEqual({ id: "manual-1", lockedBy: config.workerId, lockedAtMs: +new Date("2026-10-06T16:40:00Z"), attempts: 2 });
    const stored = discard.data.resultData as unknown as {
      bniWorkerSubmissionReceipts: Record<string, unknown>;
      keepMe: unknown;
    };
    expect(stored.bniWorkerSubmissionReceipts.PALMS).toBeUndefined();
    expect(stored.bniWorkerSubmissionReceipts.SPONSOR).toEqual(oldReceipt("sponsor")); // other receipts survive
    expect(stored.keepMe).toEqual({ x: 1 }); // and every other key
    expect(vi.mocked(claimWrites).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(downloadReport).mock.invocationCallOrder[0],
    );
  });

  test("a PALMS read that began at or after the cutoff is still carried over, and the placeholder says when it began", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: 'LOCK' }, bniWorkerSubmissionReceipts: { PALMS: acceptedReceipt('PALMS') } } } as never);
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T16:00:00.000Z")] as never);

    const out = await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(false);
    expect(out.results.get("PALMS")).toMatchObject({ success: true, htmlContent: "(already fetched)" });
    expect(out.results.get("PALMS")?.priorFetchStartedAt).toEqual(new Date("2026-10-06T16:00:00.000Z"));
    // no receipt is touched when nothing is re-read (updateMany is only the slips stamp)
    expect(claimWriteCalls().some(receiptsWritten)).toBe(false);
  });

  test("a read that began one millisecond before the cutoff is stale", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T15:59:59.999Z")] as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(true);
  });

  test("a history row without a start time cannot be shown to be fresh: re-read (fail closed)", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, null)] as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(true);
  });

  test("Slips Audit gets the same rule: a pre-cutoff read is re-read (strictly, for M) while a fresh PALMS is carried over", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: 'LOCK' }, bniWorkerSubmissionReceipts: { PALMS: acceptedReceipt('PALMS'), SLIPS_AUDIT: acceptedReceipt('SLIPS_AUDIT') } } } as never);
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
      rowAt("SLIPS_AUDIT", true, "2026-10-06T15:45:00Z"),
      rowAt("PALMS", true, "2026-10-06T16:20:00Z"),
    ] as never);

    const out = await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(false);
    expect(out.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
    expect(downloaded("SLIPS_AUDIT")).toBe(true);
    expect(slipsDownloadCall()?.[3]).toBe(M);
  });

  test("the newest history row decides: a pre-cutoff success followed by a failure is re-read, and its stale receipt still goes", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
      rowAt("PALMS", false, "2026-10-06T15:45:00Z"),
      rowAt("PALMS", true, "2026-10-06T15:30:00Z"),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { bniWorkerSubmissionReceipts: { PALMS: oldReceipt("old-palms") } },
    } as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(true);
    const stored = claimWriteCalls()[0].data.resultData as unknown as { bniWorkerSubmissionReceipts: Record<string, unknown> };
    expect(stored.bniWorkerSubmissionReceipts.PALMS).toBeUndefined();
  });

  test("a failed (success:false) receipt is not proof of anything and is left alone", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T15:30:00Z")] as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: { bniWorkerSubmissionReceipts: { PALMS: { v: 1, payloadHash: "x", result: { success: false } } } },
    } as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(true);
    // whatever is written next to it (the slips stamp), the failed PALMS receipt is carried along untouched
    for (const call of claimWriteCalls()) {
      const receipts = (call.data.resultData as unknown as { bniWorkerSubmissionReceipts: Record<string, unknown> }).bniWorkerSubmissionReceipts;
      expect(receipts.PALMS).toEqual({ v: 1, payloadHash: "x", result: { success: false } });
    }
  });

  test("nothing to discard (the old submit never produced a receipt): no write, the report is simply re-read", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T15:30:00Z")] as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: null } as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("PALMS")).toBe(true);
    // only the slips stamp is written
    expect(claimWriteCalls()).toHaveLength(1);
    expect((claimWriteCalls()[0].data.resultData as { rtLock?: unknown }).rtLock).toBeDefined();
  });

  test.each([
    ["the claim was lost (no row updated)", () => vi.mocked(claimWrites).mockRejectedValue(new pollerMock.LostClaimError("lock-1"))],
    ["the database write fails", () => vi.mocked(claimWrites).mockRejectedValue(new Error("db down"))],
  ])("if the stale receipt cannot be discarded (%s) the attempt fails closed: nothing is downloaded or submitted", async (_label, arrange) => {
    givenPalmsReadAt2100Ist();
    arrange();

    if (_label.startsWith("the claim")) {
      await expect(processJob(candidate({ attempts: 2 }), browserManager)).rejects.toMatchObject({name:"LostClaimError"});
    } else {
      const out = await processJob(candidate({ attempts: 2 }), browserManager);
      expect(out.success).toBe(false);
      expect(out.error).toBeTruthy();
    }
    expect(downloadReport).not.toHaveBeenCalled();
    expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled();
  });

  test("an RT_LOCK job follows the same rule (its reads are after the cutoff by construction, so a normal retry is unaffected)", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { rtLock: { v: 1, meetingDate: M, role: 'LOCK' }, bniWorkerSubmissionReceipts: { PALMS: acceptedReceipt('PALMS') } } } as never);
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T16:00:20Z")] as never);

    await processJob(makeJob({ attempts: 2 }), browserManager);
    expect(downloaded("PALMS")).toBe(false);

    vi.mocked(downloadReport).mockClear();
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("PALMS", true, "2026-10-06T15:59:00Z")] as never);
    await processJob(makeJob({ attempts: 2 }), browserManager);
    expect(downloaded("PALMS")).toBe(true);
  });

  test("a job without a lock target keeps today's skip rule, however old the earlier read is (outside the window, or locked out)", async () => {
    givenPalmsReadAt2100Ist();

    const out = await processJob(candidate({ attempts: 2, rtLockTarget: undefined }), browserManager);

    expect(downloaded("PALMS")).toBe(false);
    expect(out.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
    expect(claimWrites).not.toHaveBeenCalled();
  });

  test("other report types are never touched: a stale SPONSOR read is still skipped", async () => {
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([rowAt("SPONSOR", true, "2026-10-06T15:30:00Z")] as never);
    // Sponsor is outside the R&T cutoff rule, but a scrape alone is no import proof.
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: { bniWorkerSubmissionReceipts: {
      SPONSOR: { v: 1, payloadHash: "a".repeat(64), result: { success: true, recalculate: "SPONSOR",
        response: { success: true, sponsorsProcessed: 1, membersUpdated: 1 },
        alert: { reportType: "SPONSOR", chapterId: "chapter-1" } } },
    } } } as never);

    await processJob(candidate({ attempts: 2 }), browserManager);

    expect(downloaded("SPONSOR")).toBe(false);
  });
});
