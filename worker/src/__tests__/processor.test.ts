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

  test("queues one immediate job covering every report type after a successful VALIDATION", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    expect(prisma.bniFetchJob.create).toHaveBeenCalledOnce();
    const createCall = vi.mocked(prisma.bniFetchJob.create).mock.calls[0][0];
    const reportTypes = (createCall.data as { reportTypes: string[] }).reportTypes;

    expect(reportTypes).toEqual(
      expect.arrayContaining(["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"])
    );
    expect(reportTypes).toHaveLength(5);
  });

  test("resets nextScheduledAt to null when the schedule already existed (reconnect)", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    expect(prisma.bniFetchSchedule.upsert).toHaveBeenCalledOnce();
    const upsertCall = vi.mocked(prisma.bniFetchSchedule.upsert).mock.calls[0][0];
    const updateData = upsertCall.update as { isEnabled: boolean; nextScheduledAt: unknown };

    expect(updateData.isEnabled).toBe(true);
    expect(updateData.nextScheduledAt).toBeNull();
  });
});