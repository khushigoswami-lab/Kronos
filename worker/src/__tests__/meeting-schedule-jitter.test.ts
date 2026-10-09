// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  calculateNextFetchTimeAligned,
  DEFAULT_FREQUENCY_CONFIG,
  type SchedulingPhase,
} from "../utils/meeting-schedule";

beforeEach(() => {
  vi.useFakeTimers();
  // Deliberately differ from supplied now: aligned scheduling must use its argument.
  vi.setSystemTime(new Date("2026-10-08T00:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("aligned fetch jitter minimum gap", () => {
  test("Fri 9 Oct 2026 11:59 IST with minimum jitter schedules 22:47 IST, not the past", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = new Date("2026-10-09T06:29:00Z");

    const next = calculateNextFetchTimeAligned("default", DEFAULT_FREQUENCY_CONFIG.default, now);

    // 11:59 IST + 10.8 hours = 22:47 IST (17:17 UTC).
    expect(next.toISOString()).toBe("2026-10-09T17:17:00.000Z");
    expect(now.toISOString()).toBe("2026-10-09T06:29:00.000Z");
  });

  test.each([
    ["before midnight IST", "2026-10-09T18:29:00Z", 0, "2026-10-10T05:17:00.000Z"],
    ["at noon IST", "2026-10-09T06:30:00Z", 0, "2026-10-09T17:18:00.000Z"],
    ["at midnight IST", "2026-10-09T18:30:00Z", 0, "2026-10-10T05:18:00.000Z"],
    ["future negative jitter below the gap", "2026-10-09T04:30:00Z", 0, "2026-10-09T15:18:00.000Z"],
    ["future positive jitter below the gap", "2026-10-09T06:29:00Z", 0.75, "2026-10-09T17:17:00.000Z"],
    ["valid future negative jitter", "2026-10-09T06:35:00Z", 0.25, "2026-10-09T17:54:00.000Z"],
    ["valid future positive jitter", "2026-10-09T06:35:00Z", 0.75, "2026-10-09T19:06:00.000Z"],
    ["nominal twelve-hour gap", "2026-10-08T18:30:00Z", 0.5, "2026-10-09T06:30:00.000Z"],
  ])("default: %s", (_label, iso, random, expected) => {
    vi.spyOn(Math, "random").mockReturnValue(random);

    expect(calculateNextFetchTimeAligned("default", DEFAULT_FREQUENCY_CONFIG.default, new Date(iso)).toISOString())
      .toBe(expected);
  });

  test.each<[SchedulingPhase, number, string]>([
    ["t_minus_3", 0, "2026-10-09T08:54:00.000Z"], // minimum 5.4h
    ["t_minus_3", 0.5, "2026-10-09T09:30:00.000Z"], // nominal 6h
    ["t_minus_3", 0.75, "2026-10-09T09:48:00.000Z"], // positive jitter
    ["t_minus_2", 0, "2026-10-09T07:06:00.000Z"], // minimum 3.6h
    ["t_minus_2", 0.5, "2026-10-09T07:30:00.000Z"], // nominal 4h
    ["t_minus_2", 0.75, "2026-10-09T07:42:00.000Z"],
    ["t_minus_1", 0, "2026-10-09T05:18:00.000Z"], // minimum 1.8h
    ["t_minus_1", 0.5, "2026-10-09T05:30:00.000Z"], // nominal 2h
    ["t_minus_1", 0.75, "2026-10-09T05:36:00.000Z"],
  ])("%s uses supplied now and preserves jitter at random=%s", (phase, random, expected) => {
    vi.spyOn(Math, "random").mockReturnValue(random);

    expect(calculateNextFetchTimeAligned(phase, DEFAULT_FREQUENCY_CONFIG[phase], new Date("2026-10-09T03:30:00Z")).toISOString())
      .toBe(expected);
  });

  test("custom default frequency determines the minimum gap", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);

    expect(calculateNextFetchTimeAligned("default", { intervalHours: 3, jitterPercent: 5 }, new Date("2026-10-09T06:29:00Z")).toISOString())
      .toBe("2026-10-09T09:20:00.000Z"); // 2h51m minimum
  });

  test("zero jitter preserves a custom three-hour ramp interval", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);

    expect(calculateNextFetchTimeAligned("t_minus_3", { intervalHours: 3, jitterPercent: 0 }, new Date("2026-10-09T03:30:00Z")).toISOString())
      .toBe("2026-10-09T06:30:00.000Z");
  });

  test("zero default interval preserves the next noon anchor", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);

    expect(calculateNextFetchTimeAligned("default", { intervalHours: 0, jitterPercent: 10 }, new Date("2026-10-09T06:29:00Z")).toISOString())
      .toBe("2026-10-09T06:30:00.000Z");
  });

  test.each([
    { intervalHours: 0, jitterPercent: 10 },
    { intervalHours: 2, jitterPercent: 100 },
    { intervalHours: 2, jitterPercent: 150 },
  ])("a nonpositive minimum gap never adds an invented fixed delay (%j)", (frequency) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const now = new Date("2026-10-09T03:30:00Z");

    expect(calculateNextFetchTimeAligned("t_minus_1", frequency, now).toISOString())
      .toBe("2026-10-09T03:30:00.000Z");
  });

  test.each<SchedulingPhase>(["default", "t_minus_1"])("%s preserves invalid-Date behavior for nonfinite config", (phase) => {
    vi.spyOn(Math, "random").mockReturnValue(0);

    const next = calculateNextFetchTimeAligned(phase, { intervalHours: NaN, jitterPercent: 10 }, new Date("2026-10-09T03:30:00Z"));

    expect(Number.isNaN(next.getTime())).toBe(true);
  });
});
