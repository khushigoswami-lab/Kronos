// R14 MR-C unit tests for the slip-cutoff wiring in /api/ppt/auto-generate.
//
// Design decision: instead of mocking the entire POST handler (which would
// require stubbing prisma, ppt-service fetches, seating loader, slide-style
// overrides, asset-resolution walker, bundle builder, etc.), we test the
// extracted private helper `computeCutoffForRequest` directly. The helper
// owns the only new code path this MR adds — turning a request body + chapter
// row into the optional cutoff Date — and the POST handler simply forwards
// the result to `buildRulesBasedSlides` as the 6th argument plus a 400
// short-circuit when the helper throws. Both behaviors are well-covered by
// exercising the helper itself.
//
// `computeCutoffTimestamp` is mocked so this suite is robust to the parallel
// subagent shipping `src/lib/ppt/cutoff-timestamp.ts` last — we don't depend
// on its real implementation, only on its contract (returns a Date, throws on
// invalid weekday).

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => null),
}));
vi.mock("@/lib/ppt/cutoff-timestamp", () => ({
  computeCutoffTimestamp: vi.fn(),
}));

import { computeCutoffTimestamp } from "@/lib/ppt/cutoff-timestamp";
import { computeCutoffForRequest } from "../cutoff";

const WEDNESDAY_CHAPTER = {
  meetingDay: "WEDNESDAY" as const,
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

const computeCutoffMock = vi.mocked(computeCutoffTimestamp);

describe("computeCutoffForRequest (R14 MR-C)", () => {
  beforeEach(() => {
    computeCutoffMock.mockReset();
  });

  it("returns a Date for a valid meetingDate string and forwards chapter cutoff config", () => {
    // 2026-05-12 21:30 IST = 16:00 UTC on 2026-05-12.
    // This is the cutoff for a 2026-05-13 (Wed) meeting in Kronos's chapter.
    const expected = new Date("2026-05-12T16:00:00Z");
    computeCutoffMock.mockReturnValue(expected);

    const result = computeCutoffForRequest({ meetingDate: "2026-05-13" }, WEDNESDAY_CHAPTER);

    expect(result).toBeInstanceOf(Date);
    expect(result?.toISOString()).toBe("2026-05-12T16:00:00.000Z");
    expect(computeCutoffMock).toHaveBeenCalledTimes(1);
    const [meetingDateArg, configArg] = computeCutoffMock.mock.calls[0];
    expect(meetingDateArg).toBeInstanceOf(Date);
    // The helper parses "2026-05-13" as UTC midnight; assert the date the
    // mock saw matches that interpretation.
    expect((meetingDateArg as Date).toISOString()).toBe("2026-05-13T00:00:00.000Z");
    expect(configArg).toEqual({
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });
  });

  it("returns undefined when body has no meetingDate (legacy callers stay unfiltered)", () => {
    const result = computeCutoffForRequest({}, WEDNESDAY_CHAPTER);
    expect(result).toBeUndefined();
    expect(computeCutoffMock).not.toHaveBeenCalled();
  });

  it("returns undefined when meetingDate is an empty/whitespace string", () => {
    expect(computeCutoffForRequest({ meetingDate: "" }, WEDNESDAY_CHAPTER)).toBeUndefined();
    expect(computeCutoffForRequest({ meetingDate: "   " }, WEDNESDAY_CHAPTER)).toBeUndefined();
    expect(computeCutoffMock).not.toHaveBeenCalled();
  });

  it("returns undefined when meetingDate is not a string (defensive against bad clients)", () => {
    // The route reads JSON, so non-string values are possible. We treat them
    // the same as "missing" — no filter applied. The route still reaches
    // ppt-service with a valid (unfiltered) request.
    expect(
      computeCutoffForRequest({ meetingDate: 20260513 as unknown as string }, WEDNESDAY_CHAPTER),
    ).toBeUndefined();
    expect(computeCutoffMock).not.toHaveBeenCalled();
  });

  it("throws when meetingDate string is unparseable", () => {
    expect(() =>
      computeCutoffForRequest({ meetingDate: "not-a-date" }, WEDNESDAY_CHAPTER),
    ).toThrow();
    expect(computeCutoffMock).not.toHaveBeenCalled();
  });

  it("propagates throws from computeCutoffTimestamp (weekday mismatch → 400 in route)", () => {
    // Simulate the subagent #1 contract: throw when meetingDate weekday
    // doesn't match chapter.meetingDay. The POST handler catches and returns
    // a 400 with the documented error string — this assertion proves the
    // helper doesn't swallow the throw.
    computeCutoffMock.mockImplementation(() => {
      throw new Error("Meeting date weekday does not match chapter meetingDay");
    });

    expect(() =>
      // 2026-05-12 is a Tuesday — wrong day for a WEDNESDAY chapter.
      computeCutoffForRequest({ meetingDate: "2026-05-12" }, WEDNESDAY_CHAPTER),
    ).toThrow(/weekday|meetingDay/i);
    expect(computeCutoffMock).toHaveBeenCalledTimes(1);
  });
});
