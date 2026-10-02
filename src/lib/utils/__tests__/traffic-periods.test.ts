import { describe, expect, it } from "vitest";
import {
  buildRollingTrafficPeriodEntries,
  resolveRollingTrafficPeriod,
} from "../period-utils";

describe("rolling traffic periods", () => {
  it("builds the October 2026 Past, In progress, and Projected six-month windows", () => {
    expect(buildRollingTrafficPeriodEntries("2026-10")).toEqual([
      {
        startMonth: "2026-04",
        endMonth: "2026-09",
        kind: "past",
        label: "Apr '26 – Sep '26",
      },
      {
        startMonth: "2026-05",
        endMonth: "2026-10",
        kind: "current",
        label: "May '26 – Oct '26",
      },
      {
        startMonth: "2026-06",
        endMonth: "2026-11",
        kind: "future",
        label: "Jun '26 – Nov '26",
      },
    ]);
  });

  it("crosses the year boundary without using a fixed billing tenure", () => {
    expect(buildRollingTrafficPeriodEntries("2027-01")).toEqual([
      {
        startMonth: "2026-07",
        endMonth: "2026-12",
        kind: "past",
        label: "Jul '26 – Dec '26",
      },
      {
        startMonth: "2026-08",
        endMonth: "2027-01",
        kind: "current",
        label: "Aug '26 – Jan '27",
      },
      {
        startMonth: "2026-09",
        endMonth: "2027-02",
        kind: "future",
        label: "Sep '26 – Feb '27",
      },
    ]);
  });

  it("preserves a supported explicit traffic period", () => {
    expect(resolveRollingTrafficPeriod("2026-09", "2026-10")).toEqual({
      startMonth: "2026-04",
      endMonth: "2026-09",
      kind: "past",
      wasReset: false,
    });
  });

  it("normalizes missing, malformed, and stale requested periods to In progress", () => {
    expect(resolveRollingTrafficPeriod(undefined, "2026-10")).toEqual({
      startMonth: "2026-05",
      endMonth: "2026-10",
      kind: "current",
      wasReset: false,
    });
    expect(resolveRollingTrafficPeriod("not-a-month", "2026-10")).toEqual({
      startMonth: "2026-05",
      endMonth: "2026-10",
      kind: "current",
      wasReset: true,
    });
    expect(resolveRollingTrafficPeriod("2026-05", "2026-10")).toEqual({
      startMonth: "2026-05",
      endMonth: "2026-10",
      kind: "current",
      wasReset: true,
    });
  });
});
