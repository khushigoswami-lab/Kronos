// @vitest-environment node
//
// R&T lock (T1) — what evaluateSchedules() must do so that a tick always
// exists at the cutoff, in BOTH schedule modes:
//   (a) judge the chapter's phase and cutoff window on the CHAPTER's clock,
//       not the schedule's timezone (defect #4);
//   (b) never create the removed T1 evening anchor;
//   (c) never schedule its next tick past the next cutoff, so the cron
//       "jump to 1 November" (defect #3) and the 2-hourly cadence cannot
//       step over 21:30.
// Fixture: the live Kronos row (cron mode, schedule timezone "UTC").
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { evaluateSchedules } from "../queue/scheduler";
import { fakeDb, kronosSchedule } from "./helpers/fake-job-db";

const at = (iso: string) => new Date(iso);

function scheduleRow() {
  return fakeDb.state.schedules[0];
}

function created() {
  return fakeDb.state.jobs as Array<{ reportTypes: string[]; triggerType: string }>;
}

beforeEach(() => {
  fakeDb.reset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// legacy path; production rows use the ramp since the 20261009150000 migration
describe("cron mode (live Kronos row)", () => {
  test("Tue 06:00:07Z tick queues the daily job and caps the next tick at the Tue 21:30 IST cutoff", async () => {
    vi.setSystemTime(at("2026-10-06T06:00:07Z"));
    fakeDb.state.schedules = [kronosSchedule()];

    await evaluateSchedules();

    expect(created()).toHaveLength(1);
    expect(created()[0].triggerType).toBe("SCHEDULED");
    // The plain cron answer is Wed 06:00Z; the cutoff comes first.
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-06T16:00:00.000Z");
  });

  test("the cutoff tick queues no duplicate daily job and moves on to the next cron slot", async () => {
    vi.setSystemTime(at("2026-10-06T16:00:00.500Z"));
    fakeDb.state.schedules = [
      kronosSchedule({ lastScheduledAt: at("2026-10-06T06:00:07Z"), nextScheduledAt: at("2026-10-06T16:00:00Z") }),
    ];

    await evaluateSchedules();

    expect(created()).toHaveLength(0);
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-07T06:00:00.000Z");
  });

  test("Wed 06:00:07Z tick (meeting day): the next tick is next week's cutoff, not 1 November", async () => {
    vi.setSystemTime(at("2026-10-07T06:00:07Z"));
    fakeDb.state.schedules = [
      kronosSchedule({ lastScheduledAt: at("2026-10-06T16:00:00.500Z"), nextScheduledAt: at("2026-10-07T06:00:00Z") }),
    ];

    await evaluateSchedules();

    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-13T16:00:00.000Z");
  });

  test("a chapter in another timezone is capped on its own cutoff, not UTC's", async () => {
    vi.setSystemTime(at("2026-11-03T12:00:07Z")); // Tue 07:00 EST
    fakeDb.state.schedules = [
      kronosSchedule(
        { lastScheduledAt: at("2026-11-02T06:00:30Z"), nextScheduledAt: at("2026-11-03T06:00:00Z") },
        { timezone: "America/New_York" },
      ),
    ];

    await evaluateSchedules();

    // Wed 4 Nov meeting, cutoff Tue 3 Nov 21:30 EST = 02:30Z on the 4th.
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-11-04T02:30:00.000Z");
  });
});

describe("meeting-day mode", () => {
  function meetingDay(overrides: Record<string, unknown> = {}) {
    return kronosSchedule({ useMeetingDayScheduling: true, timezone: "Asia/Kolkata", ...overrides });
  }

  test("a tick whose natural next run would pass the cutoff is capped at the cutoff", async () => {
    vi.setSystemTime(at("2026-10-06T15:30:00Z")); // Tue 21:00 IST
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    fakeDb.state.schedules = [meetingDay({ nextScheduledAt: at("2026-10-06T15:29:00Z") })];

    await evaluateSchedules();

    // t_minus_1 cadence is 2 h (about 17:30Z); the cutoff is 16:00Z.
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-06T16:00:00.000Z");
  });

  test("a next run that already falls before the cutoff is left alone", async () => {
    vi.setSystemTime(at("2026-10-06T06:30:00Z")); // Tue 12:00 IST
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    fakeDb.state.schedules = [meetingDay({ nextScheduledAt: at("2026-10-06T06:29:00Z") })];

    await evaluateSchedules();

    const next = scheduleRow().nextScheduledAt as Date;
    expect(next.getTime()).toBeGreaterThan(at("2026-10-06T06:30:00Z").getTime());
    expect(next.getTime()).toBeLessThan(at("2026-10-06T16:00:00Z").getTime());
  });

  test("the removed evening anchor is never created, even on the cutoff tick", async () => {
    vi.setSystemTime(at("2026-10-06T16:00:00.500Z"));
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    fakeDb.state.schedules = [meetingDay({ nextScheduledAt: at("2026-10-06T16:00:00Z") })];

    await evaluateSchedules();

    expect(created().some((j) => j.triggerType === "T1_EVENING_ANCHOR")).toBe(false);
    expect(created().some((j) => j.triggerType === "RT_LOCK")).toBe(false); // that is ensureRtLockJobs' job
  });

  test("defect #4: schedule timezone UTC no longer shifts the window; Tue 22:00 IST is inside the chapter's window", async () => {
    vi.setSystemTime(at("2026-10-06T16:30:00Z")); // Tue 22:00 IST = 16:30 UTC
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    fakeDb.state.schedules = [meetingDay({ timezone: "UTC", nextScheduledAt: at("2026-10-06T16:29:00Z") })];

    await evaluateSchedules();

    // Inside the chapter's window nothing is queued (T3: the lock job owns PALMS and Slips Audit). Read
    // through the UTC schedule clock (cutoff 21:30 UTC) this tick would have looked like an ordinary
    // full fetch of all four report types.
    expect(created().filter((j) => j.triggerType === "SCHEDULED")).toEqual([]);
  });

  test("defect #4: Thu 00:30 IST with schedule timezone UTC is already the NEXT meeting's default phase", async () => {
    vi.setSystemTime(at("2026-10-07T19:00:00Z")); // Wed 19:00 UTC = Thu 00:30 IST
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    fakeDb.state.schedules = [meetingDay({ timezone: "UTC", nextScheduledAt: at("2026-10-07T18:59:00Z") })];

    await evaluateSchedules();

    expect(scheduleRow().lastSchedulingPhase).toBe("default");
    // The window is closed on the chapter's clock: the full report set is back.
    const cadence = created().find((j) => j.triggerType === "SCHEDULED");
    expect([...(cadence?.reportTypes ?? [])].sort()).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR", "VISITOR"]);
  });
});
