// @vitest-environment node
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

// Pin "now" so backfill month math (past 5 months) is deterministic.
const PINNED_JULY = new Date("2026-07-15T10:00:00Z");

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
    vi.useFakeTimers().setSystemTime(PINNED_JULY);
    vi.mocked(prisma.bniFetchSchedule.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("queues one immediate job covering every report type after a successful VALIDATION", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    const fullFetchCall = calls.find(
      (c) => (c[0].data as { reportTypes: string[] }).reportTypes.length === 5
    );
    expect(fullFetchCall).toBeDefined();
    const reportTypes = (fullFetchCall![0].data as { reportTypes: string[] }).reportTypes;

    expect(reportTypes).toEqual(
      expect.arrayContaining(["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"])
    );
    expect(reportTypes).toHaveLength(5);
  });

  test("backfills PALMS + SPONSOR for the preceding 5 months, not SLIPS_AUDIT", async () => {
    const job = makeValidationJob();

    await handleJobResult(job, { success: true, results: new Map() });

    const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    const backfillCalls = calls.filter(
      (c) => (c[0].data as { reportTypes: string[] }).reportTypes.length === 2
    );

    expect(backfillCalls).toHaveLength(5);

    const months = backfillCalls
      .map((c) => (c[0].data as { reportMonth: string }).reportMonth)
      .sort();
    expect(months).toEqual(["2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);

    for (const call of backfillCalls) {
      const data = call[0].data as { reportTypes: string[]; chapterId: string };
      expect(data.reportTypes).toEqual(
        expect.arrayContaining(["PALMS", "SPONSOR"])
      );
      expect(data.reportTypes).not.toContain("SLIPS_AUDIT");
      expect(data.chapterId).toBe("chapter-1");
    }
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