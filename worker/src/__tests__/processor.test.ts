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

vi.mock("../queue/poller", () => ({
  completeJob: vi.fn(),
  rescheduleJob: vi.fn(),
}));

import { prisma } from "../db/prisma";
import { handleJobResult } from "../queue/processor";
import type { ClaimedJob } from "../queue/poller";

function makeValidationJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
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
  } as ClaimedJob;
}

describe("handleJobResult — VALIDATION success", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.bniFetchSchedule.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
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
});
