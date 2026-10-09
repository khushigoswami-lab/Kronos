// @vitest-environment node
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
  // Pin Math.random to 0.5 so jitter is exactly zero
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("meeting-day scheduling week ramp (Task F02-MIN)", () => {
  test("Fri 9 Oct 11:59 IST minimum jitter persists now + 10.8h and stays not due on the next poll", async () => {
    vi.setSystemTime(at("2026-10-09T06:29:00.000Z"));
    vi.mocked(Math.random).mockReturnValue(0);
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-09T17:17:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("default");
    const jobsBeforePoll = created().length;
    vi.setSystemTime(at("2026-10-09T06:30:00.000Z"));

    await evaluateSchedules();

    expect(scheduleRow().lastScheduledAt.toISOString()).toBe("2026-10-09T06:29:00.000Z");
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-09T17:17:00.000Z");
    expect(created()).toHaveLength(jobsBeforePoll);
  });

  test.each([
    ["21:00 IST", "2026-10-13T15:30:00.000Z"],
    ["21:29:59 IST", "2026-10-13T15:59:59.000Z"],
  ])("Tue 13 Oct %s: the 21:30 chapter cutoff overrides the 1.8h minimum gap", async (_label, iso) => {
    vi.setSystemTime(at(iso));
    vi.mocked(Math.random).mockReturnValue(0);
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().some((j) => j.triggerType === "SCHEDULED")).toBe(true);
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-13T16:00:00.000Z");
    expect(scheduleRow().nextScheduledAt.getTime() - at(iso).getTime()).toBeLessThan(108 * 60_000);
  });

  test.each([
    ["21:30 IST", "2026-10-13T16:00:00.000Z", "2026-10-13T18:00:00.000Z"],
    ["23:30 IST", "2026-10-13T18:00:00.000Z", "2026-10-13T20:00:00.000Z"],
  ])("Tue 13 Oct %s: no ordinary jobs while two-hour poll timestamps continue", async (_label, iso, expected) => {
    vi.setSystemTime(at(iso));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created()).toHaveLength(0);
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe(expected);
  });

  test("Fri 9 Oct 13:00 IST (default phase) queues all four and schedules midnight IST", async () => {
    // 13:00 IST = 07:30 UTC
    vi.setSystemTime(at("2026-10-09T07:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().length).toBeGreaterThanOrEqual(1);
    const regular = created().find((j) => j.reportTypes.includes("PALMS"));
    expect(regular).toBeDefined();
    expect(regular!.reportTypes).toEqual(["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"]);
    // Midnight IST = 18:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-09T18:30:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("default");
  });

  test("Sun 11 Oct 09:00 IST (t_minus_3 phase) queues all four and schedules now + 6h", async () => {
    // 09:00 IST = 03:30 UTC
    vi.setSystemTime(at("2026-10-11T03:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created()).toHaveLength(1);
    expect(created()[0].reportTypes).toEqual(["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"]);
    // 03:30 UTC + 6h = 09:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-11T09:30:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("t_minus_3");
  });

  test("Mon 12 Oct 09:00 IST (t_minus_2 phase) queues all four and schedules now + 4h", async () => {
    // 09:00 IST = 03:30 UTC
    vi.setSystemTime(at("2026-10-12T03:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created()).toHaveLength(1);
    expect(created()[0].reportTypes).toEqual(["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"]);
    // 03:30 UTC + 4h = 07:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-12T07:30:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("t_minus_2");
  });

  test("Tue 13 Oct 12:00 IST (t_minus_1 phase) queues all four plus pre-meeting profile fetch and schedules now + 2h", async () => {
    // 12:00 IST = 06:30 UTC
    vi.setSystemTime(at("2026-10-13T06:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().length).toBeGreaterThanOrEqual(1);
    const regular = created().find((j) => j.reportTypes.includes("PALMS"));
    expect(regular).toBeDefined();
    expect(regular!.reportTypes).toEqual(["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"]);
    // 06:30 UTC + 2h = 08:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-13T08:30:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("t_minus_1");
  });

  test("Tue 13 Oct 20:45 IST (t_minus_1 phase) is capped at 21:30 IST cutoff (16:00 UTC)", async () => {
    // 20:45 IST = 15:15 UTC
    vi.setSystemTime(at("2026-10-13T15:15:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().length).toBeGreaterThanOrEqual(1);
    // Capped at 16:00:00.000Z (21:30 IST)
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-13T16:00:00.000Z");
  });

  test("Tue 13 Oct 21:30:00.5 IST (cutoff tick) queues nothing and sets next run in 2h", async () => {
    // 21:30:00.5 IST = 16:00:00.500Z
    vi.setSystemTime(at("2026-10-13T16:00:00.500Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    // Inside cutoff window: no regular fetch jobs queued
    expect(created().filter((j) => j.triggerType === "SCHEDULED")).toHaveLength(0);
    // Next run is 16:00:00.500Z + 2h = 18:00:00.500Z
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-13T18:00:00.500Z");
  });

  test("Wed 14 Oct 10:00 IST (meeting day) queues nothing and sets next run in 2h", async () => {
    // 10:00 IST = 04:30 UTC
    vi.setSystemTime(at("2026-10-14T04:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().filter((j) => j.triggerType === "SCHEDULED")).toHaveLength(0);
    // 04:30 UTC + 2h = 06:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-14T06:30:00.000Z");
  });

  test("Wed 14 Oct 23:00 IST (meeting day late) queues nothing and sets next run in 2h", async () => {
    // 23:00 IST = 17:30 UTC
    vi.setSystemTime(at("2026-10-14T17:30:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created().filter((j) => j.triggerType === "SCHEDULED")).toHaveLength(0);
    // 17:30 UTC + 2h = 19:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-14T19:30:00.000Z");
  });

  test("Thu 15 Oct 00:30 IST (day after meeting) queues all four and schedules noon IST", async () => {
    // 00:30 IST = 2026-10-14T19:00:00.000Z
    vi.setSystemTime(at("2026-10-14T19:00:00.000Z"));
    fakeDb.state.schedules = [kronosSchedule({ useMeetingDayScheduling: true })];

    await evaluateSchedules();

    expect(created()).toHaveLength(1);
    expect(created()[0].reportTypes).toEqual(["PALMS", "SPONSOR", "VISITOR", "SLIPS_AUDIT"]);
    // Noon IST = 06:30 UTC
    expect(scheduleRow().nextScheduledAt.toISOString()).toBe("2026-10-15T06:30:00.000Z");
    expect(scheduleRow().lastSchedulingPhase).toBe("default");
  });
});
