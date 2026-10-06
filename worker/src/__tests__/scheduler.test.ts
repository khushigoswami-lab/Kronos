// @vitest-environment node
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

// Pin time to a Thursday in "default" phase (4 days before next Wed meeting) so
// the time-sensitive scheduler branches (T-1 anchor, profile-fetch on t_minus_1)
// don't fire and the dedupe/phase-transition assertions stay deterministic
// regardless of when the suite runs.
const PINNED_THURSDAY = new Date("2026-05-07T10:00:00Z");

// Mock prisma before importing the scheduler
vi.mock("../db/prisma", () => ({
  prisma: {
    bniFetchSchedule: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    bniFetchJob: {
      create: vi.fn(),
      findFirst: vi.fn(),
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

import { prisma } from "../db/prisma";
import { evaluateSchedules } from "../queue/scheduler";

// Helpers -------------------------------------------------------------------

function makeSchedule(overrides: Partial<{
  lastScheduledAt: Date | null;
  nextScheduledAt: Date | null;
  useMeetingDayScheduling: boolean;
  isEnabled: boolean;
}> = {}) {
  const defaults = {
    id: "schedule-1",
    chapterId: "chapter-1",
    isEnabled: true,
    useMeetingDayScheduling: true,
    // nextScheduledAt in the past → schedule is "due"
    nextScheduledAt: new Date(Date.now() - 60_000),
    // lastScheduledAt very recent → only 2h ago (< 10.8h minimum for default phase)
    lastScheduledAt: new Date(Date.now() - 2 * 60 * 60 * 1_000),
    lastSchedulingPhase: null,
    frequencyConfig: null,
    autoFetchPalms: true,
    autoFetchSponsor: true,
    autoFetchSlipsAudit: true,
    autoImportReports: true,
    timezone: "Asia/Kolkata",
    earlyMonthCron: "0 6 1-7 * *",
    midMonthCron: "0 6 8-24 * *",
    lateMonthCron: "0 6,18 25-31 * *",
    chapter: {
      // Thursday (day after Wed meeting) → "default" phase (6 days until next Wed)
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      bniCredential: { encryptedUsername: "u", encryptedPassword: "p", iv: "iv", isValidated: true },
    },
  };
  return { ...defaults, ...overrides };
}

// ---------------------------------------------------------------------------
// Fix 1 — phase-transition gap: job must be created regardless of lastScheduledAt
// ---------------------------------------------------------------------------

describe("evaluateSchedules — phase transition", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers().setSystemTime(PINNED_THURSDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("creates a job when nextScheduledAt is overdue even if lastScheduledAt is recent (< minInterval)", async () => {
    // Simulates the Tuesday-night T-1 → Wednesday default transition:
    // nextScheduledAt fired (it's due), but lastScheduledAt was only 2h ago
    // (the last T-1 job ran 2h ago, which is < 10.8h minimum for default phase).
    // The scheduler must NOT block job creation just because shouldFetchNow returns false.
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({
        // nextScheduledAt overdue (schedule is due)
        nextScheduledAt: new Date(Date.now() - 60_000),
        // lastScheduledAt 2h ago — well within the phase-transition gap
        lastScheduledAt: new Date(Date.now() - 2 * 60 * 60 * 1_000),
      }),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).toHaveBeenCalledOnce();
  });

  test("creates a job even when lastScheduledAt is null (first ever run)", async () => {
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({ lastScheduledAt: null }),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).toHaveBeenCalledOnce();
  });

  test("always advances nextScheduledAt after evaluation so the schedule does not busy-loop", async () => {
    // Even when shouldFetchNow returned false (pre-fix), nextScheduledAt must be updated
    // so the schedule is not evaluated on every single poll cycle.
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({
        nextScheduledAt: new Date(Date.now() - 60_000),
        lastScheduledAt: new Date(Date.now() - 2 * 60 * 60 * 1_000),
      }),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchSchedule.update).toHaveBeenCalledOnce();
    const updateCall = vi.mocked(prisma.bniFetchSchedule.update).mock.calls[0][0];
    // nextScheduledAt must be in the future
    expect((updateCall.data as { nextScheduledAt: Date }).nextScheduledAt.getTime())
      .toBeGreaterThan(Date.now());
  });
});

// ---------------------------------------------------------------------------
// Fix 3 — dedup: no duplicate job when one is already pending/processing
// ---------------------------------------------------------------------------

describe("evaluateSchedules — deduplication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers().setSystemTime(PINNED_THURSDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not create a job when a pending job already exists for the same chapter", async () => {
    // lastScheduledAt far enough in the past so shouldFetchNow = true (old logic would allow creation)
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({
        nextScheduledAt: new Date(Date.now() - 60_000),
        lastScheduledAt: new Date(Date.now() - 13 * 60 * 60 * 1_000), // 13h ago — shouldFetchNow is true
      }),
    ] as never);
    // Existing pending job
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue({
      id: "existing-job",
      status: "PENDING",
    } as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  test("does not create a job when a processing job already exists for the same chapter", async () => {
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({
        nextScheduledAt: new Date(Date.now() - 60_000),
        lastScheduledAt: new Date(Date.now() - 13 * 60 * 60 * 1_000),
      }),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue({
      id: "existing-job",
      status: "PROCESSING",
    } as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  test("creates a job when no pending/processing job exists", async () => {
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
      makeSchedule({
        nextScheduledAt: new Date(Date.now() - 60_000),
        lastScheduledAt: new Date(Date.now() - 13 * 60 * 60 * 1_000),
      }),
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).toHaveBeenCalledOnce();
  });
});

describe("evaluateSchedules validation gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers().setSystemTime(PINNED_THURSDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not run a manually enabled schedule until its credentials validate", async () => {
    const schedule = makeSchedule({
      nextScheduledAt: new Date(Date.now() - 60_000),
      lastScheduledAt: null,
    });
    schedule.chapter.bniCredential.isValidated = false;
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([schedule] as never);

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchSchedule.update).not.toHaveBeenCalled();
  });
});
