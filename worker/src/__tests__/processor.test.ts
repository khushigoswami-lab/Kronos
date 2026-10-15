import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
import { vi, describe, test, expect, beforeEach } from "vitest";

// Mock prisma before importing the processor
vi.mock("../db/prisma", () => ({
  prisma: {
    bniFetchSchedule: {
      upsert: vi.fn(),
    },
    bniFetchJob: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
    bniCredential: {
      update: vi.fn(),
    },
  },
}));

vi.mock("../utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("../queue/poller", async () => {
  const { prisma } = await import("../db/prisma");
  return (await import("./helpers/mock-claim-api")).mockClaimApi(prisma);
});

import * as pollerMock from "../queue/poller";
const claimWrites = (pollerMock as unknown as ReturnType<typeof import("./helpers/mock-claim-api").mockClaimApi>).writes;

import { prisma } from "../db/prisma";
import { handleJobResult } from "../queue/processor";
import type { ClaimedJob } from "../queue/poller";

function makeValidationJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return capturedClaim({
    id: "job-1",
    chapterId: "chapter-1",
    reportTypes: ["SPONSOR"],
    reportMonth: null,
    priority: 100,
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: new Date(),
    startedAt: new Date(),
    completedAt: null,
    lockedAt: new Date(),
    lockedBy: "worker-1",
    resultData: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    triggeredBy: "user-1",
    triggerType: "VALIDATION",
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

describe("handleJobResult — VALIDATION success", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.bniFetchSchedule.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: null } as never);
    vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);
  });

  test("records validation completion without enabling a schedule or queuing reports", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniCredential.update).toHaveBeenCalledWith({
      where: { chapterId: "chapter-1" },
      data: { validationStatus: "COMPLETED" },
    });
  });

  test("keeps a manual stop intact when a validation result arrives after worker restart", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });


  test("preserves canonical submission receipts when the worker finalizes the job", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: {
        bniWorkerSubmissionReceipts: { PROFILE_SYNC: { v: 1, payloadHash: "hash", result: { refreshed: 1 } } },
        bniAutomationCommandReceipts: { ENABLE: { v: 1 } },
      },
    } as never);
    const job = makeValidationJob({ triggerType: "MANUAL" });
    const { completeJob } = await import("../queue/poller");

    await handleJobResult(job, {
      success: true,
      results: new Map([["PALMS", { success: true, reportType: "PALMS", fileBuffer: Buffer.from("x") }]]),
    });

    expect(completeJob).toHaveBeenCalledWith(
      job,
      true,
      expect.any(Function),
    );
    expect(claimWrites.mock.calls.at(-1)![0].data.resultData).toEqual(expect.objectContaining({
        PALMS: { success: true, fileSize: 1, error: null },
        bniWorkerSubmissionReceipts: expect.any(Object),
        bniAutomationCommandReceipts: expect.any(Object),
      }));
  });

  test("does not erase a route receipt when a later report exhausts its retries", async () => {
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({
      resultData: {
        bniWorkerSubmissionReceipts: { PROFILE_SYNC: { v: 1, payloadHash: "hash", result: { refreshed: 1 } } },
        bniAutomationCommandReceipts: { ENABLE: { v: 1 } },
      },
    } as never);
    const job = makeValidationJob({ triggerType: "MANUAL", attempts: 3, maxAttempts: 3 });
    const { completeJob } = await import("../queue/poller");

    await handleJobResult(job, { success: false, results: new Map(), error: "second report failed" });

    expect(completeJob).toHaveBeenCalledWith(
      job,
      false,
      expect.any(Function),
      "second report failed",
    );
    expect(claimWrites.mock.calls.at(-1)![0].data.resultData).toEqual(expect.objectContaining({
      bniWorkerSubmissionReceipts: expect.any(Object), bniAutomationCommandReceipts: expect.any(Object),
    }));
  });
});
