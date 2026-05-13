// @vitest-environment node
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", () => ({
  prisma: {
    bniFetchSchedule: { findMany: vi.fn(), update: vi.fn() },
    bniFetchJob: { create: vi.fn(), findFirst: vi.fn() },
  },
}));

vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { prisma } from "../db/prisma";
import { evaluateSchedules } from "../queue/scheduler";

// Pin a clock inside the Kronos cutoff window: Tue 23:00 IST (cutoff was 21:30,
// window ends Wed 23:59 IST). For a Wednesday-meeting chapter this is a couple
// of hours past anchor and a typical "next cadence tick" moment.
const INSIDE_WINDOW = new Date("2026-05-12T17:30:00Z"); // 23:00 IST Tue

// A clock just before the cutoff (Tue 21:00 IST) — outside window.
const BEFORE_CUTOFF = new Date("2026-05-12T15:30:00Z"); // 21:00 IST Tue

function makeSchedule(overrides: Record<string, unknown> = {}) {
  return {
    id: "schedule-1",
    chapterId: "chapter-1",
    isEnabled: true,
    useMeetingDayScheduling: true,
    nextScheduledAt: new Date(Date.now() - 60_000),
    lastScheduledAt: new Date(Date.now() - 13 * 60 * 60 * 1_000),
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
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      bniCredential: { encryptedUsername: "u", encryptedPassword: "p", iv: "iv" },
    },
    ...overrides,
  };
}

describe("evaluateSchedules — cadence skip after successful SLIPS_AUDIT in window (MR-D)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("inside window: skips cadence creation when a SLIPS_AUDIT job has already completed in this window", async () => {
    vi.useFakeTimers().setSystemTime(INSIDE_WINDOW);
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([makeSchedule()] as never);

    // First findFirst call = existing PENDING/PROCESSING dedupe → null (no active job).
    // Second findFirst call = the new window-successful-job check → return a completed job.
    // Third findFirst call = anchor T1_EVENING_ANCHOR dedupe → return existing anchor (already fired).
    vi.mocked(prisma.bniFetchJob.findFirst)
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({ id: "completed-anchor", status: "COMPLETED" } as never)
      .mockResolvedValueOnce({ id: "completed-anchor", status: "COMPLETED" } as never);

    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    // No new cadence job created (cadence skip kicked in).
    // No new anchor job created (anchor dedupe).
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  test("inside window: still creates SLIPS_AUDIT cadence job when no successful one has happened yet (anchor failed all retries)", async () => {
    vi.useFakeTimers().setSystemTime(INSIDE_WINDOW);
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([makeSchedule()] as never);

    // No active job, no successful job in window, no anchor recently → all three return null.
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    // Cadence creates a SLIPS_AUDIT-only job; anchor block also fires (isAtT1EveningAnchor
    // returns true at this clock for Kronos, but 23:00 IST is past 21:30 so anchor checks
    // anchor-window membership not a single-instant check — it returns true since we're
    // still in the "at/after anchor" range on T-1 day).
    expect(prisma.bniFetchJob.create).toHaveBeenCalled();
    const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    const cadenceCall = calls.find((c) => (c[0].data as { triggerType: string }).triggerType === "SCHEDULED");
    expect(cadenceCall).toBeDefined();
    expect((cadenceCall![0].data as { reportTypes: string[] }).reportTypes).toEqual(["SLIPS_AUDIT"]);
  });

  test("outside window: cadence runs normally regardless of any completed-job history", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([makeSchedule()] as never);

    // No active job; the new "successfulJobInWindow" check is skipped entirely
    // because inCutoffWindow=false. Anchor dedupe also returns null (anchor
    // hasn't fired yet at 21:00, before 21:30).
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    const cadenceCall = calls.find((c) => (c[0].data as { triggerType: string }).triggerType === "SCHEDULED");
    expect(cadenceCall).toBeDefined();
    // Full reportTypes outside window (not restricted to SLIPS_AUDIT).
    expect((cadenceCall![0].data as { reportTypes: string[] }).reportTypes).toEqual([
      "PALMS",
      "SPONSOR",
      "SLIPS_AUDIT",
    ]);
  });

  test("inside window: cadence-job that succeeded earlier in window also suppresses subsequent ticks", async () => {
    // Same semantic as test 1 but the prior successful job has triggerType=SCHEDULED
    // rather than T1_EVENING_ANCHOR — covers the case where the anchor failed all
    // retries, the next cadence tick created a fresh SLIPS_AUDIT job, that job
    // succeeded, and now the cadence tick after THAT should also be suppressed.
    vi.useFakeTimers().setSystemTime(INSIDE_WINDOW);
    vi.mocked(prisma.bniFetchSchedule.findMany).mockResolvedValue([makeSchedule()] as never);

    vi.mocked(prisma.bniFetchJob.findFirst)
      .mockResolvedValueOnce(null as never)  // existing active dedupe
      .mockResolvedValueOnce({ id: "completed-cadence", status: "COMPLETED" } as never)  // successful SLIPS_AUDIT in window
      .mockResolvedValueOnce(null as never); // anchor dedupe — say anchor never succeeded but the cadence did

    vi.mocked(prisma.bniFetchJob.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchSchedule.update).mockResolvedValue({} as never);

    await evaluateSchedules();

    // No SCHEDULED cadence job created. Anchor block STILL may fire (no recent anchor),
    // so verify only the cadence is suppressed.
    const calls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    const cadenceCall = calls.find((c) => (c[0].data as { triggerType: string }).triggerType === "SCHEDULED");
    expect(cadenceCall).toBeUndefined();
  });
});
