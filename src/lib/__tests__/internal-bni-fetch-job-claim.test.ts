import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const mockTx = {
    $executeRaw: vi.fn(),
    bniFetchJob: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  return {
    mockTx,
    mockPrisma: {
      $transaction: vi.fn(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
    },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import {
  InternalBniSubmissionConflictError,
  withClaimedBniSubmission,
} from "@/lib/internal-bni-fetch-job-claim";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_ID = "22222222-2222-4222-8222-222222222222";
const CLAIMED_AT = new Date();

function claimedJob(overrides: Record<string, unknown> = {}) {
  return {
    id: JOB_ID,
    chapterId: CHAPTER_ID,
    status: "PROCESSING",
    lockedBy: "worker-one",
    lockedAt: CLAIMED_AT,
    attempts: 1,
    reportTypes: ["PALMS"],
    resultData: {
      bniAutomationCommandReceipt: { v: 1, preserved: true },
      existingNamespace: { retains: "value" },
    },
    ...overrides,
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    jobId: JOB_ID,
    workerId: "worker-one",
    claim: { id: JOB_ID, lockedBy: "worker-one", lockedAtMs: +CLAIMED_AT, attempts: 1 },
    reportType: "PALMS" as const,
    expectedReportTypes: ["PALMS"] as const,
    requestedChapterId: CHAPTER_ID,
    payload: { htmlContent: "<html>same report</html>", reportMonth: "2026-10" },
    ...overrides,
  };
}

describe("withClaimedBniSubmission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.$executeRaw.mockResolvedValue(1);
    mockTx.bniFetchJob.findUnique.mockResolvedValue(claimedJob());
    mockTx.bniFetchJob.update.mockResolvedValue({});
  });

  it("rejects a new submission when the persisted worker claim does not match before callback writes", async () => {
    const apply = vi.fn();

    await expect(
      withClaimedBniSubmission(input({ workerId: "other-worker" }), apply),
    ).rejects.toMatchObject({ status: 409 });
    expect(apply).not.toHaveBeenCalled();
    expect(mockTx.bniFetchJob.update).not.toHaveBeenCalled();
  });

  it("rejects an expired processing claim before callback writes", async () => {
    mockTx.bniFetchJob.findUnique.mockResolvedValue(claimedJob({
      lockedAt: new Date(Date.now() - 300001),
    }));
    const apply = vi.fn();

    await expect(withClaimedBniSubmission(input(), apply)).rejects.toMatchObject({ status: 409 });
    expect(apply).not.toHaveBeenCalled();
  });

  it("rejects a missing job, wrong state, and report type outside the persisted job scope", async () => {
    const apply = vi.fn();
    mockTx.bniFetchJob.findUnique.mockResolvedValueOnce(null);
    await expect(withClaimedBniSubmission(input(), apply)).rejects.toMatchObject({ status: 404 });

    mockTx.bniFetchJob.findUnique.mockResolvedValueOnce(claimedJob({ status: "PENDING" }));
    await expect(withClaimedBniSubmission(input(), apply)).rejects.toMatchObject({ status: 409 });

    mockTx.bniFetchJob.findUnique.mockResolvedValueOnce(claimedJob({ reportTypes: ["SPONSOR"] }));
    await expect(withClaimedBniSubmission(input(), apply)).rejects.toMatchObject({ status: 409 });
    expect(apply).not.toHaveBeenCalled();
  });

  it("derives the chapter from the locked job and rejects a mixed body chapter before callback writes", async () => {
    const apply = vi.fn();

    await expect(
      withClaimedBniSubmission(input({ requestedChapterId: "33333333-3333-4333-8333-333333333333" }), apply),
    ).rejects.toMatchObject({ status: 409 });
    expect(apply).not.toHaveBeenCalled();
  });

  it("persists a namespaced receipt while preserving existing result namespaces", async () => {
    const apply = vi.fn().mockResolvedValue({ success: true, recordsImported: 2 });

    const result = await withClaimedBniSubmission(input(), apply);

    expect(result).toMatchObject({
      chapterId: CHAPTER_ID,
      result: { success: true, recordsImported: 2 },
      replayed: false,
    });
    expect(mockTx.bniFetchJob.update).toHaveBeenCalledWith({
      where: { id: JOB_ID },
      data: {
        resultData: expect.objectContaining({
          bniAutomationCommandReceipt: { v: 1, preserved: true },
          existingNamespace: { retains: "value" },
          bniWorkerSubmissionReceipts: expect.objectContaining({
            PALMS: expect.objectContaining({
              v: 1,
              result: { success: true, recordsImported: 2 },
              payloadHash: expect.any(String),
            }),
          }),
        }),
      },
    });
  });

  it("replays an accepted matching receipt after the job is no longer processing", async () => {
    const initial = await withClaimedBniSubmission(
      input(),
      vi.fn().mockResolvedValue({ success: true, recordsImported: 2 }),
    );
    const update = mockTx.bniFetchJob.update.mock.calls[0][0];
    mockTx.bniFetchJob.findUnique.mockResolvedValue(claimedJob({
      status: "COMPLETED",
      lockedBy: null,
      lockedAt: null,
      resultData: update.data.resultData,
    }));
    const apply = vi.fn();

    await expect(withClaimedBniSubmission(input(), apply)).resolves.toMatchObject({
      replayed: true,
      result: initial.result,
    });
    expect(apply).not.toHaveBeenCalled();
  });

  it("rejects changed canonical payload for the same job and report receipt", async () => {
    const initial = await withClaimedBniSubmission(
      input(),
      vi.fn().mockResolvedValue({ success: true, recordsImported: 2 }),
    );
    const update = mockTx.bniFetchJob.update.mock.calls[0][0];
    mockTx.bniFetchJob.findUnique.mockResolvedValue(claimedJob({
      resultData: update.data.resultData,
    }));

    await expect(
      withClaimedBniSubmission(input({ payload: { htmlContent: "<html>changed</html>", reportMonth: "2026-10" } }), vi.fn()),
    ).rejects.toBeInstanceOf(InternalBniSubmissionConflictError);
    expect(initial.replayed).toBe(false);
  });
});
