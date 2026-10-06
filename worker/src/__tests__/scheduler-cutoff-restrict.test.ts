// @vitest-environment node
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

// R14 MR-B: while the chapter is inside its cutoff window the meeting-day scheduler must
// not queue PALMS / SPONSOR / VISITOR, and must suppress the pre-meeting
// CHAPTER_ROSTER+MEMBER_TRAINING profile fetch.
//
// R&T lock (T1): the T1_EVENING_ANCHOR job is gone. The guaranteed fetch at
// the cutoff is now the RT_LOCK job created by ensureRtLockJobs()
// (rt-lock-scheduler.test.ts), independent of the schedule mode, so this
// scheduler must never create an anchor any more.
//
// R&T lock (T3): the post-cutoff Slips Audit cadence (a SLIPS_AUDIT job about every two hours
// through the meeting day) is gone as well. After the cutoff the lock job owns Slips Audit and
// PALMS; a cadence job would only be gutted by the claim filter, or, if the lock failed, would
// re-import slips behind the owner's back. Inside the window this scheduler queues nothing.
//
// All test times are pinned in chapter-local IST so phase computation and
// the cutoff-window check both see the same date components. The host
// timezone is Asia/Calcutta in this dev environment, which matches the
// chapter timezone used in the makeSchedule factory.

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
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      // R14 cutoff config: T-1 21:30 IST (matches Kronos defaults).
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      bniCredential: { encryptedUsername: "u", encryptedPassword: "p", iv: "iv", isValidated: true },
    },
  };
  return { ...defaults, ...overrides };
}

/** Convenience: prime all prisma mocks for a single-schedule evaluation. */
function primeMocks() {
  vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([
    makeSchedule(),
  ] as never);
  vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
  vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);
}

/**
 * Find a bniFetchJob.create call by triggerType. Returns the data payload
 * passed to prisma.bniFetchJob.create, or undefined if no such call exists.
 */
function findCreateCallByTriggerType(triggerType: string):
  | { reportTypes: string[]; priority: number; triggerType: string }
  | undefined {
  const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
  for (const call of calls) {
    const arg = call[0] as { data: { reportTypes: string[]; priority: number; triggerType: string } };
    if (arg.data.triggerType === triggerType) return arg.data;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Test cases
// ---------------------------------------------------------------------------

describe("evaluateSchedules — R14 cutoff-window restriction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // --------------------------------------------------------------------------
  // 1. Pre-cutoff Tuesday 21:00 IST (T-1 evening, before 21:30 anchor).
  //    Outside the cutoff window — cadence schedules the full reportTypes set,
  //    pre-meeting profile fetch fires (phase = t_minus_1), no anchor.
  // --------------------------------------------------------------------------
  test("Tue 21:00 IST — outside window: full reportTypes, profile fetch fires, no anchor", async () => {
    // Tue May 12, 2026 21:00 IST = Tue 15:30 UTC. Window opens at 21:30 IST → not yet inside.
    vi.useFakeTimers().setSystemTime(new Date("2026-05-12T15:30:00Z"));
    primeMocks();

    await evaluateSchedules();

    // Exactly two create calls: the cadence job + the pre-meeting profile fetch.
    // No anchor (it hasn't reached 21:30 IST yet).
    expect(prisma.bniFetchJob.create).toHaveBeenCalledTimes(2);

    const cadence = findCreateCallByTriggerType("SCHEDULED");
    expect(cadence).toBeDefined();
    // Outside window → full set (cadence call inspected; profile call also uses SCHEDULED,
    // so we filter by reportTypes content).
    const cadenceCalls = vi.mocked(prisma.bniFetchJob.create).mock.calls
      .map(c => (c[0] as { data: { reportTypes: string[]; triggerType: string } }).data)
      .filter(d => d.triggerType === "SCHEDULED");
    expect(cadenceCalls).toHaveLength(2);

    // One SCHEDULED call carries the cadence reportTypes (PALMS + SPONSOR + SLIPS_AUDIT),
    // the other carries the profile fetch (CHAPTER_ROSTER + MEMBER_TRAINING).
    const cadenceJob = cadenceCalls.find(d => d.reportTypes.includes("SLIPS_AUDIT"));
    const profileJob = cadenceCalls.find(d => d.reportTypes.includes("CHAPTER_ROSTER"));
    expect(cadenceJob?.reportTypes.sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
    expect(profileJob?.reportTypes.sort()).toEqual(["CHAPTER_ROSTER", "MEMBER_TRAINING"]);

    // No T1_EVENING_ANCHOR-typed call yet (we're before 21:30).
    expect(findCreateCallByTriggerType("T1_EVENING_ANCHOR")).toBeUndefined();
  });

  // --------------------------------------------------------------------------
  // 2. At-cutoff Tuesday 21:30 IST exactly. Inside cutoff window.
  //    Nothing is queued: no cadence job (the RT_LOCK job, created by
  //    ensureRtLockJobs(), owns Slips Audit now), no anchor, no profile fetch.
  // --------------------------------------------------------------------------
  test("Tue 21:30 IST — window opens: no cadence job, no anchor, no profile fetch", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-05-12T16:00:00Z"));
    primeMocks();

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(findCreateCallByTriggerType("T1_EVENING_ANCHOR")).toBeUndefined();
    expect(findCreateCallByTriggerType("RT_LOCK")).toBeUndefined(); // created by ensureRtLockJobs, not here
    // the schedule still advances, so it is not re-evaluated on every poll
    expect(prisma.bniFetchSchedule.update).toHaveBeenCalledTimes(1);
  });

  // --------------------------------------------------------------------------
  // 3. Mid-window Wednesday 14:00 IST (meeting day, still in window).
  //    Same: the Slips Audit cadence that used to run here is removed.
  // --------------------------------------------------------------------------
  test.each([
    ["Wed 00:30 IST", "2026-05-12T19:00:00Z"],
    ["Wed 14:00 IST", "2026-05-13T08:30:00Z"],
    ["Wed 23:59 IST", "2026-05-13T18:29:00Z"],
  ])("%s — inside the window on the meeting day: nothing is queued (no Slips Audit cadence)", async (_label, iso) => {
    vi.useFakeTimers().setSystemTime(new Date(iso));
    primeMocks();

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchSchedule.update).toHaveBeenCalledTimes(1);
  });

  // --------------------------------------------------------------------------
  // 4. Window-end-plus-one Thursday 00:01 IST (window has closed).
  //    Cadence: schedules SLIPS_AUDIT + PALMS + SPONSOR (full set, next meeting).
  //    Anchor false. No profile fetch (phase = default, not t_minus_1).
  // --------------------------------------------------------------------------
  test("Thu 00:01 IST — window closed: full reportTypes restored, no anchor, no profile fetch", async () => {
    // Thu May 14, 2026 00:01 IST = Wed 18:31 UTC.
    vi.useFakeTimers().setSystemTime(new Date("2026-05-13T18:31:00Z"));
    primeMocks();

    await evaluateSchedules();

    // Exactly one create — the cadence job with the full report-type set.
    expect(prisma.bniFetchJob.create).toHaveBeenCalledTimes(1);

    const cadence = findCreateCallByTriggerType("SCHEDULED");
    expect(cadence).toBeDefined();
    expect(cadence?.reportTypes.sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);

    expect(findCreateCallByTriggerType("T1_EVENING_ANCHOR")).toBeUndefined();
  });

  // --------------------------------------------------------------------------
  // 5. Pre-cutoff Monday 10:00 IST (T-2 phase, well outside window).
  //    Cadence: full set. Anchor false. Profile fetch not in t_minus_1.
  // --------------------------------------------------------------------------
  test("Mon 10:00 IST — T-2, outside window: full reportTypes, no anchor, no profile fetch", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-05-11T04:30:00Z"));
    primeMocks();

    await evaluateSchedules();

    expect(prisma.bniFetchJob.create).toHaveBeenCalledTimes(1);

    const cadence = findCreateCallByTriggerType("SCHEDULED");
    expect(cadence).toBeDefined();
    expect(cadence?.reportTypes.sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);

    expect(findCreateCallByTriggerType("T1_EVENING_ANCHOR")).toBeUndefined();
  });
});
