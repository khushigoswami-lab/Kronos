import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
//
// R&T lock (T1) — the REAL job-completion path must stamp the proof that
// isEffectiveRtLockRow() needs. Review finding: nothing in production wrote
// resultData.rtLock.slipsMeetingDate / slipsOutcome, so a fully successful
// RT_LOCK job was never "effective", the gate reopened and a second lock job ran
// 15 minutes later (re-importing PALMS and SLIPS_AUDIT after the cutoff).
//
// These tests drive handleJobResult / mergeWorkerResultData as shipped, with only
// the database and poller.completeJob mocked.
import { vi, describe, test, expect, beforeEach } from "vitest";

vi.mock("../db/prisma", () => ({
  prisma: {
    bniFetchJob: { findUnique: vi.fn(), updateMany: vi.fn() },
    bniCredential: { update: vi.fn() },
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
import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import { completeJob } from "../queue/poller";
import * as pollerMock from "../queue/poller";
const claimWrites = (pollerMock as unknown as ReturnType<typeof import("./helpers/mock-claim-api").mockClaimApi>).writes;
import { handleJobResult } from "../queue/processor";
import type { ProcessResult } from "../queue/processor";
import type { ClaimedJob } from "../queue/poller";
import type { DownloadResult } from "../browser/report-download";
import { isEffectiveRtLockRow, slipsStampFromResults, withRtLockSlipsStamp } from "../queue/rt-lock";

const M = "2026-10-07";
const RECEIPTS_OK = {
  PALMS: { v: 1, payloadHash: "p", result: { success: true } },
  SLIPS_AUDIT: { v: 1, payloadHash: "s", result: { success: true } },
};

function lockResultData(extra: Record<string, unknown> = {}, rtLockExtra: Record<string, unknown> = {}) {
  return {
    rtLock: { v: 1, meetingDate: M, cutoffAt: "2026-10-06T16:00:00.000Z", timezone: "Asia/Kolkata", role: "LOCK", seq: 1, ...rtLockExtra },
    ...extra,
  };
}

function makeJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return capturedClaim({
    id: "lock-1",
    chapterId: "chapter-1",
    reportTypes: ["PALMS", "SLIPS_AUDIT"],
    reportMonth: null,
    priority: 1000,
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: new Date("2026-10-06T16:00:00Z"),
    startedAt: new Date("2026-10-06T16:00:05Z"),
    completedAt: null,
    lockedAt: new Date("2026-10-06T16:00:05Z"),
    lockedBy: "worker-1",
    resultData: lockResultData(),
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

function slipsImported(date = M): DownloadResult {
  return { success: true, reportType: "SLIPS_AUDIT", htmlContent: "<slips/>", slipsOutcome: "IMPORTED", slipsMeetingDate: date };
}

function results(entries: Array<[BniReportType, DownloadResult]>): ProcessResult["results"] {
  return new Map(entries);
}

/** The shape of the stored job result these tests inspect. */
type StoredResultData = {
  rtLock?: Record<string, unknown>;
  bniWorkerSubmissionReceipts?: Record<string, unknown>;
  [key: string]: unknown;
};

function completedWith(): StoredResultData {
  const call = vi.mocked(completeJob).mock.calls.at(-1);
  expect(call).toBeDefined();
  expect(call![1]).toBe(true);
  expect(call![0].claim).toBeDefined();
  return claimWrites.mock.calls.at(-1)![0].data.resultData as StoredResultData;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("slipsStampFromResults", () => {
  test("reads the outcome and meeting date from a successful Slips Audit result", () => {
    expect(slipsStampFromResults(results([["SLIPS_AUDIT", slipsImported()]]))).toEqual({
      slipsMeetingDate: M,
      slipsOutcome: "IMPORTED",
    });
  });

  test("a MEETING_COMPLETE result carries the same fields", () => {
    const complete: DownloadResult = { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M };
    expect(slipsStampFromResults(results([["SLIPS_AUDIT", complete]]))).toEqual({ slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE" });
  });

  test.each([
    ["no Slips Audit result", results([["PALMS", { success: true, reportType: "PALMS", htmlContent: "<p/>" }]])],
    ["a failed Slips Audit result", results([["SLIPS_AUDIT", { ...slipsImported(), success: false, error: "x" }]])],
    ["the 'already fetched' placeholder of a retry", results([["SLIPS_AUDIT", { success: true, reportType: "SLIPS_AUDIT", htmlContent: "(already fetched)" }]])],
    ["a non-strict download that did not report a date", results([["SLIPS_AUDIT", { success: true, reportType: "SLIPS_AUDIT", htmlContent: "<slips/>" }]])],
    ["a malformed meeting date", results([["SLIPS_AUDIT", slipsImported("07/10/2026")]])],
  ])("returns null for %s", (_label, input) => {
    expect(slipsStampFromResults(input)).toBeNull();
  });
});

describe("withRtLockSlipsStamp", () => {
  const stamp = { slipsMeetingDate: M, slipsOutcome: "IMPORTED" as const };

  test("merges into rtLock and keeps every other key, receipts included", () => {
    const merged = withRtLockSlipsStamp(lockResultData({ bniWorkerSubmissionReceipts: RECEIPTS_OK, PALMS: { success: true } }), stamp) as StoredResultData;
    expect(merged.rtLock).toMatchObject({ meetingDate: M, seq: 1, role: "LOCK", slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(merged.bniWorkerSubmissionReceipts).toEqual(RECEIPTS_OK);
    expect(merged.PALMS).toEqual({ success: true });
  });

  test("is a no-op without an rtLock marker (a job that is not a lock)", () => {
    const input = { PALMS: { success: true } };
    expect(withRtLockSlipsStamp(input, stamp)).toBe(input);
    expect(withRtLockSlipsStamp(null, stamp)).toBeNull();
    expect(withRtLockSlipsStamp("legacy", stamp)).toBe("legacy");
  });
});

describe("handleJobResult — RT_LOCK success stamps the slips proof", () => {
  test("a fully successful lock job becomes effective: stamp + receipts + meeting date line up", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: lockResultData({ bniWorkerSubmissionReceipts: RECEIPTS_OK }),
    } as never);

    await handleJobResult(makeJob(), {
      success: true,
      results: results([
        ["PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" }],
        ["SLIPS_AUDIT", slipsImported()],
      ]),
    });

    const data = completedWith();
    expect(data.rtLock).toMatchObject({ meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(data.bniWorkerSubmissionReceipts).toEqual(RECEIPTS_OK);
    expect(data.SLIPS_AUDIT).toEqual({ success: true, fileSize: null, error: null });
    expect(isEffectiveRtLockRow(data, M)).toBe(true);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("a Complete meeting is recorded as MEETING_COMPLETE and is effective without a slips receipt", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: lockResultData({ bniWorkerSubmissionReceipts: { PALMS: RECEIPTS_OK.PALMS } }),
    } as never);

    await handleJobResult(makeJob(), {
      success: true,
      results: results([
        ["PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" }],
        ["SLIPS_AUDIT", { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M }],
      ]),
    });

    const data = completedWith();
    expect(data.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "MEETING_COMPLETE" });
    expect(isEffectiveRtLockRow(data, M)).toBe(true);
  });

  test("a retry that skipped Slips Audit keeps the stamp an earlier attempt persisted", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: lockResultData({ bniWorkerSubmissionReceipts: RECEIPTS_OK }, { slipsMeetingDate: M, slipsOutcome: "IMPORTED" }),
    } as never);

    await handleJobResult(makeJob({ attempts: 2 }), {
      success: true,
      results: results([
        ["PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" }],
        ["SLIPS_AUDIT", { success: true, reportType: "SLIPS_AUDIT", htmlContent: "(already fetched)" }],
      ]),
    });

    const data = completedWith();
    expect(data.rtLock).toMatchObject({ slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(isEffectiveRtLockRow(data, M)).toBe(true);
  });

  test("Slips Audit read for a different meeting is recorded as such and is NOT effective", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: lockResultData({ bniWorkerSubmissionReceipts: RECEIPTS_OK }),
    } as never);

    await handleJobResult(makeJob(), {
      success: true,
      results: results([
        ["PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" }],
        ["SLIPS_AUDIT", slipsImported("2026-09-30")],
      ]),
    });

    const data = completedWith();
    expect(data.rtLock?.slipsMeetingDate).toBe("2026-09-30");
    expect(isEffectiveRtLockRow(data, M)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith("RT lock job completed but is not an effective lock", expect.objectContaining({ jobId: "lock-1", meetingDate: M }));
  });

  test("no Slips Audit proof at all: completes, writes no stamp, warns that it is not effective", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: lockResultData({ bniWorkerSubmissionReceipts: { PALMS: RECEIPTS_OK.PALMS } }),
    } as never);

    await handleJobResult(makeJob(), { success: true, results: results([["PALMS", { success: true, reportType: "PALMS", htmlContent: "<palms/>" }]]) });

    const data = completedWith();
    expect(data.rtLock?.slipsMeetingDate).toBeUndefined();
    expect(isEffectiveRtLockRow(data, M)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith("RT lock job completed but is not an effective lock", expect.objectContaining({ jobId: "lock-1" }));
  });

  test("rejects completion when the locked persisted row no longer exists", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue(null as never);

    await expect(handleJobResult(makeJob(), { success: true, results: results([["SLIPS_AUDIT", slipsImported()]]) })).rejects.toMatchObject({ name: "LostClaimError" });
    expect(claimWrites).not.toHaveBeenCalled();
  });

  test("other job types are left exactly as before: no rtLock marker is invented", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: null } as never);

    await handleJobResult(makeJob({ triggerType: "MANUAL", resultData: null }), {
      success: true,
      results: results([["SLIPS_AUDIT", slipsImported()]]),
    });

    const data = completedWith();
    expect(data.rtLock).toBeUndefined();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
