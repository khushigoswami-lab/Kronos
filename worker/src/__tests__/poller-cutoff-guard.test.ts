// @vitest-environment node
//
// R14 / MR-B — tests for the pure `decideCutoffWindowAction` post-cutoff guard.
//
// This is the belt-and-braces server-side guard in the worker poll loop:
// even if a non-SLIPS_AUDIT job was queued just BEFORE the cutoff but only
// polled INSIDE the cutoff window, the guard tells the caller in `index.ts`
// to reschedule it past the window instead of executing it.
//
// `decideCutoffWindowAction` is a pure function (no DB, no clock), so we
// can unit-test it directly without mocking the poll loop or processor.
//
// All anchors are documented in UTC and chapter-local time. Asia/Kolkata is
// UTC+5:30 year-round (no DST). For a Kronos-like chapter:
//   - meetingDay: WEDNESDAY
//   - slipCutoffDayOffset: -1 (default — T-1)
//   - slipCutoffTimeOfDay: "21:30" (default)
// the cutoff window is [Tue 21:30 IST, Wed 23:59:59 IST] inclusive.

import { vi, describe, test, expect } from "vitest";

// Mock prisma / config / logger before importing poller.ts — none of them
// are exercised by `decideCutoffWindowAction` (it's pure), but the module
// imports them at top level.
vi.mock("../db/prisma", () => ({
  prisma: {
    bniFetchJob: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

vi.mock("../config", () => ({
  config: {
    workerId: "test-worker",
    lockTimeoutMs: 600_000,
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

import { decideCutoffWindowAction, type ClaimedJob } from "../queue/poller";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

type ReportType = "PALMS" | "SPONSOR" | "SLIPS_AUDIT" | "CHAPTER_ROSTER" | "MEMBER_TRAINING";

interface JobOverrides {
  reportTypes?: ReportType[];
  triggerType?: string;
  meetingDay?: string;
  timezone?: string;
  slipCutoffDayOffset?: number;
  slipCutoffTimeOfDay?: string;
}

/**
 * Build a minimal ClaimedJob suitable for `decideCutoffWindowAction`. The
 * guard only reads `triggerType`, `reportTypes`, and `chapter.{meetingDay,
 * timezone, slipCutoffDayOffset, slipCutoffTimeOfDay}` — everything else is
 * filler to satisfy the `ClaimedJob` shape.
 */
function makeJob(overrides: JobOverrides = {}): ClaimedJob {
  return {
    id: "job-test",
    chapterId: "chapter-kronos",
    reportTypes: (overrides.reportTypes ?? ["PALMS"]) as never,
    reportMonth: null,
    priority: 0,
    status: "PROCESSING" as never,
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: new Date(),
    startedAt: new Date(),
    completedAt: null,
    lockedAt: new Date(),
    lockedBy: "test-worker",
    resultData: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    triggeredBy: "SYSTEM",
    triggerType: overrides.triggerType ?? "SCHEDULED",
    chapter: {
      id: "chapter-kronos",
      name: "Kronos",
      timezone: overrides.timezone ?? "Asia/Kolkata",
      meetingDay: overrides.meetingDay ?? "WEDNESDAY",
      slipCutoffDayOffset: overrides.slipCutoffDayOffset ?? -1,
      slipCutoffTimeOfDay: overrides.slipCutoffTimeOfDay ?? "21:30",
    },
  } as ClaimedJob;
}

// ---------------------------------------------------------------------------
// Anchor instants (UTC → IST)
// ---------------------------------------------------------------------------

// Friday 2026-05-08 10:00 IST = 04:30 UTC. Friday is firmly outside the
// Tue-21:30..Wed-23:59 window for a Wednesday-meeting chapter.
const FRIDAY_DEFAULT_PHASE = new Date("2026-05-08T04:30:00Z");

// Wednesday 2026-05-13 14:00 IST = 08:30 UTC. Inside window (window ends Wed 23:59).
const WED_AFTERNOON_INSIDE = new Date("2026-05-13T08:30:00Z");

// Tuesday 2026-05-12 21:31 IST = 16:01 UTC. 1 min INTO window.
const TUE_21_31_IST = new Date("2026-05-12T16:01:00Z");

// Tuesday 2026-05-12 21:29 IST = 15:59 UTC. 1 min BEFORE window.
const TUE_21_29_IST = new Date("2026-05-12T15:59:00Z");

// Tuesday 2026-05-12 21:25 IST = 15:55 UTC. Job creation time (pre-cutoff).
const TUE_21_25_IST = new Date("2026-05-12T15:55:00Z");

// Tuesday 2026-05-12 21:35 IST = 16:05 UTC. Job poll time (post-cutoff).
const TUE_21_35_IST = new Date("2026-05-12T16:05:00Z");

// ---------------------------------------------------------------------------
// Scenario 1 — Outside window (Friday default phase): all combos run.
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — outside cutoff window (Friday)", () => {
  test("PALMS-only outside window → run", () => {
    const job = makeJob({ reportTypes: ["PALMS"] });
    expect(decideCutoffWindowAction(FRIDAY_DEFAULT_PHASE, job)).toBe("run");
  });

  test("SPONSOR-only outside window → run", () => {
    const job = makeJob({ reportTypes: ["SPONSOR"] });
    expect(decideCutoffWindowAction(FRIDAY_DEFAULT_PHASE, job)).toBe("run");
  });

  test("SLIPS_AUDIT-only outside window → run", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT"] });
    expect(decideCutoffWindowAction(FRIDAY_DEFAULT_PHASE, job)).toBe("run");
  });

  test("[PALMS, SPONSOR, SLIPS_AUDIT] outside window → run", () => {
    const job = makeJob({ reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT"] });
    expect(decideCutoffWindowAction(FRIDAY_DEFAULT_PHASE, job)).toBe("run");
  });

  test("[CHAPTER_ROSTER, MEMBER_TRAINING] outside window → run", () => {
    const job = makeJob({ reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] });
    expect(decideCutoffWindowAction(FRIDAY_DEFAULT_PHASE, job)).toBe("run");
  });
});

// ---------------------------------------------------------------------------
// Scenario 2 — Inside window (Wednesday afternoon, before meeting day end)
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — inside cutoff window (Wed 14:00 IST)", () => {
  test("SLIPS_AUDIT-only inside window → run (allowed)", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT"] });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("PALMS-only inside window → reschedule", () => {
    const job = makeJob({ reportTypes: ["PALMS"] });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("reschedule");
  });

  test("SPONSOR-only inside window → reschedule", () => {
    const job = makeJob({ reportTypes: ["SPONSOR"] });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("reschedule");
  });

  test("[SLIPS_AUDIT, PALMS] inside window → reschedule (not SLIPS_AUDIT-only)", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT", "PALMS"] });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("reschedule");
  });

  test("[CHAPTER_ROSTER, MEMBER_TRAINING] inside window → reschedule", () => {
    const job = makeJob({ reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("reschedule");
  });
});

// ---------------------------------------------------------------------------
// Scenario 3 — triggerType === "T1_EVENING_ANCHOR" always runs inside window
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — T1_EVENING_ANCHOR inside window always runs", () => {
  test("T1_EVENING_ANCHOR + SLIPS_AUDIT-only inside window → run", () => {
    const job = makeJob({
      reportTypes: ["SLIPS_AUDIT"],
      triggerType: "T1_EVENING_ANCHOR",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("T1_EVENING_ANCHOR + PALMS inside window → run (anchor exempt)", () => {
    const job = makeJob({
      reportTypes: ["PALMS"],
      triggerType: "T1_EVENING_ANCHOR",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("T1_EVENING_ANCHOR + [PALMS, SPONSOR, SLIPS_AUDIT] inside window → run", () => {
    const job = makeJob({
      reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT"],
      triggerType: "T1_EVENING_ANCHOR",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("T1_EVENING_ANCHOR + [CHAPTER_ROSTER, MEMBER_TRAINING] inside window → run", () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
      triggerType: "T1_EVENING_ANCHOR",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });
});

// ---------------------------------------------------------------------------
// Scenario 4 — Boundary: 1 min after cutoff (inside) vs 1 min before (outside)
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — boundary minute", () => {
  test("Tue 21:31 IST (1 min after cutoff): PALMS-only → reschedule", () => {
    const job = makeJob({ reportTypes: ["PALMS"] });
    expect(decideCutoffWindowAction(TUE_21_31_IST, job)).toBe("reschedule");
  });

  test("Tue 21:31 IST (1 min after cutoff): SLIPS_AUDIT-only → run", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT"] });
    expect(decideCutoffWindowAction(TUE_21_31_IST, job)).toBe("run");
  });

  test("Tue 21:29 IST (1 min before cutoff): PALMS-only → run", () => {
    const job = makeJob({ reportTypes: ["PALMS"] });
    expect(decideCutoffWindowAction(TUE_21_29_IST, job)).toBe("run");
  });

  test("Tue 21:29 IST (1 min before cutoff): [SLIPS_AUDIT, PALMS] → run", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT", "PALMS"] });
    expect(decideCutoffWindowAction(TUE_21_29_IST, job)).toBe("run");
  });

  test("Tue 21:29 IST (1 min before cutoff): SLIPS_AUDIT-only → run", () => {
    const job = makeJob({ reportTypes: ["SLIPS_AUDIT"] });
    expect(decideCutoffWindowAction(TUE_21_29_IST, job)).toBe("run");
  });
});

// ---------------------------------------------------------------------------
// Scenario 5 — Race condition: job created at 21:25, polled at 21:35.
// This is THE race condition the plan calls out: a non-SLIPS_AUDIT job
// queued legitimately before cutoff that only gets picked up after cutoff.
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — race condition (queued before, polled after)", () => {
  test("PALMS job created Tue 21:25, polled Tue 21:35 → reschedule", () => {
    // scheduledFor of 21:25 is what the scheduler wrote; the guard only
    // cares about NOW (21:35), not scheduledFor — but we wire it up faithfully
    // to make the test mirror the production race.
    const job = makeJob({
      reportTypes: ["PALMS"],
      triggerType: "SCHEDULED",
    });
    job.scheduledFor = TUE_21_25_IST;
    expect(decideCutoffWindowAction(TUE_21_35_IST, job)).toBe("reschedule");
  });

  test("Sanity check: same job, evaluated at scheduledFor (21:25) → run", () => {
    // Confirms the race-detection isn't an artifact — at queue time the
    // job WAS allowed. The guard only flips to reschedule once `now` is
    // past 21:30.
    const job = makeJob({
      reportTypes: ["PALMS"],
      triggerType: "SCHEDULED",
    });
    job.scheduledFor = TUE_21_25_IST;
    expect(decideCutoffWindowAction(TUE_21_25_IST, job)).toBe("run");
  });

  test("SLIPS_AUDIT-only race: created 21:25, polled 21:35 → run (allowed)", () => {
    // SLIPS_AUDIT is the only report type that runs inside the cutoff window
    // — that's the whole point of the audit (it reflects in-meeting edits).
    const job = makeJob({
      reportTypes: ["SLIPS_AUDIT"],
      triggerType: "SCHEDULED",
    });
    job.scheduledFor = TUE_21_25_IST;
    expect(decideCutoffWindowAction(TUE_21_35_IST, job)).toBe("run");
  });
});

// ---------------------------------------------------------------------------
// Scenario 6 — VALIDATION, MANUAL, CONNECT_INITIAL_FETCH, CONNECT_BACKFILL
// always run inside the cutoff window so credential setup and manual fetches
// are never delayed.
// ---------------------------------------------------------------------------

describe("decideCutoffWindowAction — setup & manual triggers run inside cutoff window", () => {
  test("VALIDATION inside window → run", () => {
    const job = makeJob({
      reportTypes: ["SPONSOR"],
      triggerType: "VALIDATION",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("MANUAL inside window → run", () => {
    const job = makeJob({
      reportTypes: ["PALMS", "SPONSOR"],
      triggerType: "MANUAL",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("CONNECT_INITIAL_FETCH inside window → run", () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"],
      triggerType: "CONNECT_INITIAL_FETCH",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });

  test("CONNECT_BACKFILL inside window → run", () => {
    const job = makeJob({
      reportTypes: ["PALMS", "SPONSOR"],
      triggerType: "CONNECT_BACKFILL",
    });
    expect(decideCutoffWindowAction(WED_AFTERNOON_INSIDE, job)).toBe("run");
  });
});

