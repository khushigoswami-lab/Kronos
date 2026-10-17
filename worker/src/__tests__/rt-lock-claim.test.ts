import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
//
// R&T lock (T3) — after the lock, nothing may import PALMS or SLIPS_AUDIT for that meeting until
// the meeting day ends, and when the lock job itself failed the first successful run that
// imports both becomes the lock ("promotion").
//
// Two seams are covered here, both against the in-memory job table (helpers/fake-job-db.ts):
//   1. applyRtLockToClaimedJob(job, now): the claim-time filter. It drops PALMS/SLIPS_AUDIT from
//      the PERSISTED reportTypes (so the app's claim check agrees), records the drop, completes a
//      job with nothing left without logging in, and marks the jobs that can still become the lock
//      with the strict meeting they must read (job.rtLockTarget).
//   2. handleJobResult(...): the real completion path, which promotes a successful candidate.
//
// Live Kronos: Asia/Kolkata, WEDNESDAY, offset -1, "21:30". Meeting Wed 2026-10-07:
//   cutoffAt    = 2026-10-06T16:00:00.000Z (Tue 21:30 IST)
//   windowEndAt = 2026-10-07T18:29:59.999Z (Wed 23:59:59.999 IST)
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
// processor.ts imports the browser stack; completion never reaches it.
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import type { BniReportType } from "@prisma/client";
import type { DownloadResult } from "../browser/report-download";
import type { ClaimedJob } from "../queue/poller";
import { config } from "../config";
import { logger } from "../utils/logger";
import { handleJobResult } from "../queue/processor";
import { applyRtLockToClaimedJob, findEffectiveRtLock, isEffectiveRtLockRow } from "../queue/rt-lock";
import { fakeDb, KRONOS_CHAPTER, effectiveLockJob, rtLockJob } from "./helpers/fake-job-db";

const LEGACY_LEASE = config.lockTimeoutMs;
const M = "2026-10-07";
const at = (iso: string) => new Date(iso);
const LOCK_DONE = at("2026-10-06T16:11:00Z");
const ALL4: BniReportType[] = ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"];

const RECEIPTS_OK = {
  PALMS: { v: 1, payloadHash: "p", result: { success: true } },
  SLIPS_AUDIT: { v: 1, payloadHash: "s", result: { success: true } },
};

interface AddedJob {
  claimed: ClaimedJob;
  row: any;
}

/** Puts a PROCESSING job (owned by this worker) in the table and returns a claimed copy, as claimNextJob would. */
function addClaimed(overrides: Record<string, unknown> = {}): AddedJob {
  const row = {
    id: "job-1",
    chapterId: KRONOS_CHAPTER.id,
    triggerType: "MANUAL",
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    priority: 100,
    reportTypes: [...ALL4],
    reportMonth: null,
    scheduledFor: at("2026-10-06T16:15:00Z"),
    createdAt: at("2026-10-06T16:15:00Z"),
    updatedAt: at("2026-10-06T16:15:00Z"),
    startedAt: at("2026-10-06T16:20:00Z"),
    completedAt: null,
    lockedAt: at("2026-10-06T16:20:00Z"),
    lockedBy: config.workerId,
    lastError: null,
    resultData: null,
    triggeredBy: "user-1",
    ...overrides,
  };
  fakeDb.state.jobs.push(row);
  return { claimed: capturedClaim({ ...row, chapter: KRONOS_CHAPTER }) as unknown as ClaimedJob, row };
}

function addEffectiveLock(overrides: Record<string, unknown> = {}) {
  const lock = { ...effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE }), ...overrides };
  fakeDb.state.jobs.push(lock);
  return lock;
}

beforeEach(() => {
  fakeDb.reset();
  config.lockTimeoutMs = 24 * 60 * 60_000;
  vi.useFakeTimers();
  vi.setSystemTime(at("2026-10-06T16:20:00Z"));
  for (const fn of [logger.info, logger.warn, logger.error, logger.debug]) vi.mocked(fn).mockClear();
});
afterEach(() => {
  config.lockTimeoutMs = LEGACY_LEASE;
  vi.useRealTimers();
});

describe("applyRtLockToClaimedJob — an effective lock exists, inside the window", () => {
  test("1. MANUAL [PALMS,SPONSOR,SLIPS_AUDIT,VISITOR] at 16:20Z keeps only [SPONSOR,VISITOR]: persisted, recorded, logged", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed({
      resultData: { bniWorkerSubmissionReceipts: { SPONSOR: { v: 1, payloadHash: "x", result: { success: true } } } },
    });

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"));

    expect(decision).toBe("RUN");
    // persisted, so the app's validateNewClaim refuses a PALMS / SLIPS_AUDIT submit from this job
    expect(row.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
    // and in memory, so processJob only fetches those
    expect(claimed.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
    expect(row.status).toBe("PROCESSING");
    expect(row.resultData.rtLockSkipped).toEqual({
      v: 1,
      stage: "CLAIM",
      meetingDate: M,
      lockJobId: "lock-effective",
      lockedAt: LOCK_DONE.toISOString(),
      dropped: ["PALMS", "SLIPS_AUDIT"],
      at: "2026-10-06T16:20:30.000Z",
    });
    // existing keys (the app's receipts above all) survive
    expect(row.resultData.bniWorkerSubmissionReceipts.SPONSOR.result.success).toBe(true);
    expect(logger.info).toHaveBeenCalledWith(
      "R&T locked: dropped report types from job",
      expect.objectContaining({ jobId: "job-1", meetingDate: M, lockJobId: "lock-effective", dropped: ["PALMS", "SLIPS_AUDIT"], remaining: ["SPONSOR", "VISITOR"] }),
    );
    // not a lock candidate: nothing about it can become the lock any more
    expect(claimed.rtLockTarget).toBeUndefined();
  });

  test("the write is conditional on this worker still owning the claim: a lost claim is not run", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed();
    row.lockedBy = "another-worker";

    await expect(applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"))).rejects.toMatchObject({name:"LostClaimError"});
    expect(row.reportTypes).toEqual(ALL4);
    expect(row.lockedBy).toBe("another-worker");

  });

  test("2. a [SLIPS_AUDIT] job has nothing left: COMPLETED without a login, reportTypes emptied", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed({ reportTypes: ["SLIPS_AUDIT"] });

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"));

    expect(decision).toBe("DONE");
    expect(row.status).toBe("COMPLETED");
    expect(row.reportTypes).toEqual([]);
    expect(row.lockedBy).toBeNull();
    expect(row.resultData.rtLockSkipped.dropped).toEqual(["SLIPS_AUDIT"]);
  });

  test("a job with no locked type is left exactly as it was (no write, no log)", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed({ reportTypes: ["SPONSOR", "VISITOR"] });
    const before = JSON.stringify(row);

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"))).toBe("RUN");

    expect(JSON.stringify({ ...row, updatedAt: JSON.parse(before).updatedAt })).toBe(before);
    expect(row.updatedAt).toEqual(new Date());
    expect(logger.info).not.toHaveBeenCalledWith("R&T locked: dropped report types from job", expect.anything());
  });

  test("3a. VALIDATION [SPONSOR] is unchanged", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed({ triggerType: "VALIDATION", reportTypes: ["SPONSOR"] });

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"))).toBe("RUN");
    expect(row.reportTypes).toEqual(["SPONSOR"]);
  });

  test("3b. VALIDATION [SLIPS_AUDIT] still runs (it must log in to validate the credentials) but with nothing to fetch", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed({ triggerType: "VALIDATION", reportTypes: ["SLIPS_AUDIT"] });

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"));

    expect(decision).toBe("RUN");
    expect(claimed.reportTypes).toEqual([]);
    expect(row.reportTypes).toEqual([]);
    expect(row.status).toBe("PROCESSING"); // not completed: processJob still runs the login
  });

  test.each(["CONNECT_INITIAL_FETCH", "CONNECT_BACKFILL", "T1_EVENING_ANCHOR", "SCHEDULED"])(
    "12. a %s job is filtered like any other",
    async (triggerType) => {
      addEffectiveLock();
      const { claimed, row } = addClaimed({ triggerType, reportTypes: ["CHAPTER_ROSTER", "PALMS", "SPONSOR", "SLIPS_AUDIT"] });

      await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"));

      expect(row.reportTypes).toEqual(["CHAPTER_ROSTER", "SPONSOR"]);
    },
  );

  test("an RT_LOCK job claimed after a PROMOTED lock has both types dropped and completes with nothing to do (and is not itself the lock)", async () => {
    addEffectiveLock({ id: "promoted", triggerType: "MANUAL", resultData: { ...effectiveLockJob({ meetingDate: M, completedAt: LOCK_DONE, role: "PROMOTED" }).resultData } });
    const second = rtLockJob({ id: "lock-2", status: "PROCESSING", attempts: 1, seq: 2 });
    Object.assign(second, { lockedAt: at("2026-10-06T16:30:00Z"), lockedBy: config.workerId });
    fakeDb.state.jobs.push(second);
    const claimed = capturedClaim({ ...second, chapter: KRONOS_CHAPTER }) as unknown as ClaimedJob;

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:30:05Z"));

    expect(decision).toBe("DONE");
    expect(second.status).toBe("COMPLETED");
    expect(second.reportTypes).toEqual([]);
    expect(isEffectiveRtLockRow(second.resultData, M)).toBe(false);
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M))?.id).toBe("promoted");
  });

  test("the effective lock job itself is never filtered", async () => {
    const lock = addEffectiveLock();
    // A completed effective row has no live claim. A stale worker cannot reopen it.
    const claimed = capturedClaim({ ...lock, lockedAt: new Date(), lockedBy: config.workerId, attempts: 1, chapter: KRONOS_CHAPTER }) as unknown as ClaimedJob;
    await expect(applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"))).rejects.toMatchObject({name:"LostClaimError"});
    expect(lock.status).toBe("COMPLETED");
    expect(claimed.reportTypes).toEqual(["PALMS", "SLIPS_AUDIT"]);
  });

  test("a lock for another meeting or another chapter does not filter this job", async () => {
    fakeDb.state.jobs.push(effectiveLockJob({ id: "other-meeting", meetingDate: "2026-09-30", completedAt: at("2026-09-29T16:11:00Z") }));
    fakeDb.state.jobs.push(effectiveLockJob({ id: "other-chapter", chapterId: "chapter-other", meetingDate: M, completedAt: LOCK_DONE }));
    const { claimed, row } = addClaimed();

    await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:20:30Z"));

    expect(row.reportTypes).toEqual(ALL4);
  });

  test("the filter applies on the meeting day too, up to the last millisecond of the window", async () => {
    addEffectiveLock();
    const wed = addClaimed({ id: "wed" });
    await applyRtLockToClaimedJob(wed.claimed, at("2026-10-07T06:00:30Z")); // the 11:30 IST cron job
    expect(wed.row.reportTypes).toEqual(["SPONSOR", "VISITOR"]);

    const edge = addClaimed({ id: "edge" });
    await applyRtLockToClaimedJob(edge.claimed, at("2026-10-07T18:29:59.999Z"));
    expect(edge.row.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
  });

  test("4. at 2026-10-07T18:30:30Z the window is over: nothing is dropped and no lock lookup is needed", async () => {
    addEffectiveLock();
    const { claimed, row } = addClaimed();
    fakeDb.prisma.bniFetchJob.findMany.mockClear();

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-07T18:30:30Z"))).toBe("RUN");

    expect(row.reportTypes).toEqual(ALL4);
    expect(claimed.rtLockTarget).toBeUndefined();
    expect(fakeDb.prisma.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  test("before the cutoff the filter does nothing (the quiet period, not this filter, orders the queue)", async () => {
    addEffectiveLock({ completedAt: at("2026-10-06T10:00:00Z") }); // cannot exist in practice; proves the window check comes first
    const { claimed, row } = addClaimed();

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-06T15:59:59.999Z"))).toBe("RUN");
    expect(row.reportTypes).toEqual(ALL4);
  });
});

describe("applyRtLockToClaimedJob — an RT_LOCK that comes too late", () => {
  function lockClaimed() {
    const row = rtLockJob({ id: "lock-1", status: "PROCESSING", attempts: 1 }) as any;
    Object.assign(row, { lockedAt: at("2026-10-07T18:31:00Z"), lockedBy: config.workerId });
    fakeDb.state.jobs.push(row);
    return { row, claimed: capturedClaim({ ...row, chapter: KRONOS_CHAPTER }) as unknown as ClaimedJob };
  }

  test("5. claimed at 2026-10-07T18:31Z for meeting 2026-10-07: FAILED as expired, final, never run", async () => {
    const { row, claimed } = lockClaimed();

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-07T18:31:00Z"));

    expect(decision).toBe("DONE");
    expect(row.status).toBe("FAILED");
    expect(row.lastError).toMatch(/expired/i);
    // final: not claimable again (attempts used up), so it cannot hold the gate or be re-expired three times
    expect(row.attempts).toBe(row.maxAttempts);
    expect(row.lockedBy).toBeNull();
    expect(row.resultData.rtLock.meetingDate).toBe(M); // the marker is preserved
    expect(row.lastError).toMatch(/expired/i);
  });

  test("one millisecond before the end of the meeting day it still runs", async () => {
    const { row, claimed } = lockClaimed();

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-07T18:29:59.999Z"))).toBe("RUN");
    expect(row.status).toBe("PROCESSING");
  });
});

describe("applyRtLockToClaimedJob — no effective lock yet: who can still become the lock", () => {
  test("6a. a MANUAL [PALMS,SPONSOR,SLIPS_AUDIT,VISITOR] claimed at 16:40Z gets the strict target M and keeps all its types", async () => {
    fakeDb.state.jobs.push(rtLockJob({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") }));
    const { claimed, row } = addClaimed();

    const decision = await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:40:00Z"));

    expect(decision).toBe("RUN");
    expect(claimed.rtLockTarget).toBe(M);
    expect(row.reportTypes).toEqual(ALL4);
  });

  test("a job without Slips Audit has no strict target (PALMS alone cannot be the lock; SPONSOR is not R&T)", async () => {
    const palms = addClaimed({ id: "palms", reportTypes: ["PALMS"] });
    const sponsor = addClaimed({ id: "sponsor", reportTypes: ["SPONSOR", "VISITOR"] });

    await applyRtLockToClaimedJob(palms.claimed, at("2026-10-06T16:40:00Z"));
    await applyRtLockToClaimedJob(sponsor.claimed, at("2026-10-06T16:40:00Z"));

    expect(palms.claimed.rtLockTarget).toBeUndefined();
    expect(sponsor.claimed.rtLockTarget).toBeUndefined();
  });

  test("a [SLIPS_AUDIT]-only job reads strictly for M (defect #10) and is a promotion candidate", async () => {
    const { claimed } = addClaimed({ reportTypes: ["SLIPS_AUDIT"] });

    await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:40:00Z"));

    expect(claimed.rtLockTarget).toBe(M);
  });

  test("an RT_LOCK job targets the meeting it was created for", async () => {
    const row = rtLockJob({ id: "lock-1", status: "PROCESSING", attempts: 1 }) as any;
    Object.assign(row, { lockedAt: at("2026-10-06T16:00:05Z"), lockedBy: config.workerId });
    fakeDb.state.jobs.push(row);
    const claimed = capturedClaim({ ...row, chapter: KRONOS_CHAPTER }) as unknown as ClaimedJob;

    expect(await applyRtLockToClaimedJob(claimed, at("2026-10-06T16:00:06Z"))).toBe("RUN");
    expect(claimed.rtLockTarget).toBe(M);
    expect(claimed.reportTypes).toEqual(["PALMS", "SLIPS_AUDIT"]);
  });

  test("outside the window there is no target at all (Thursday 00:10 IST: the next meeting's window has not opened)", async () => {
    const { claimed } = addClaimed();

    await applyRtLockToClaimedJob(claimed, at("2026-10-07T18:40:00Z"));

    expect(claimed.rtLockTarget).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Promotion, through the real completion path
// ---------------------------------------------------------------------------

function palmsOk(): DownloadResult {
  return { success: true, reportType: "PALMS", htmlContent: "<palms/>" };
}
function slipsImported(date = M): DownloadResult {
  return { success: true, reportType: "SLIPS_AUDIT", htmlContent: "<slips/>", slipsOutcome: "IMPORTED", slipsMeetingDate: date };
}
function resultsOf(entries: Array<[BniReportType, DownloadResult]>) {
  return { success: true, results: new Map(entries) };
}
/** What processJob records for a report it skipped on a retry: the placeholder plus when that earlier read began. */
function alreadyFetched(reportType: BniReportType, startedAtIso: string): DownloadResult {
  return { success: true, reportType, htmlContent: "(already fetched)", priorFetchStartedAt: new Date(startedAtIso) };
}

/** A candidate job whose submits produced `receipts` (as the app persists them inside its import transaction). */
function addCandidate(opts: { id?: string; receipts?: Record<string, unknown>; lockedAt?: Date; types?: BniReportType[]; target?: string | null; triggerType?: string } = {}) {
  const { claimed, row } = addClaimed({
    id: opts.id ?? "manual-1",
    triggerType: opts.triggerType ?? "MANUAL",
    reportTypes: opts.types ?? ALL4,
    lockedAt: opts.lockedAt ?? at("2026-10-06T16:40:00Z"),
    resultData: { bniWorkerSubmissionReceipts: opts.receipts ?? RECEIPTS_OK },
  });
  // The claim filter marks a candidate with the strict meeting; `target: null` models a job that was not marked.
  claimed.rtLockTarget = opts.target === undefined ? M : (opts.target ?? undefined);
  return { claimed, row };
}

describe("promotion: the first successful run containing SLIPS_AUDIT becomes the lock", () => {
  beforeEach(() => {
    fakeDb.state.jobs.push(rtLockJob({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") }));
  });

  test("6b. success with both receipts and a slips stamp for M: marker PROMOTED, effective from its completedAt, serialised under the advisory lock", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate();

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.status).toBe("COMPLETED");
    expect(row.completedAt.toISOString()).toBe("2026-10-06T16:50:00.000Z");
    expect(row.resultData.rtLock).toMatchObject({
      v: 1,
      meetingDate: M,
      cutoffAt: "2026-10-06T16:00:00.000Z",
      timezone: "Asia/Kolkata",
      role: "PROMOTED",
      promotedFromTriggerType: "MANUAL",
      slipsMeetingDate: M,
      slipsOutcome: "IMPORTED",
      attemptClaimedAt: "2026-10-06T16:40:00.000Z",
    });
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
    const lock = await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M);
    expect(lock).toMatchObject({ id: "manual-1", triggerType: "MANUAL" });
    expect(lock?.completedAt.toISOString()).toBe("2026-10-06T16:50:00.000Z");
    expect(fakeDb.prisma.$transaction).toHaveBeenCalledTimes(1);
    const sql = String((fakeDb.prisma.$executeRaw.mock.calls[0][0] as readonly string[]).join("?"));
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(logger.info).toHaveBeenCalledWith("R&T lock promoted", expect.objectContaining({ jobId: "manual-1", meetingDate: M, promotedFromTriggerType: "MANUAL" }));
    // the worker's own per-report outcomes are still recorded next to the marker
    expect(row.resultData.PALMS).toEqual({ success: true, fileSize: null, error: null });
  });

  test("6c. once promoted, a job claimed afterwards has PALMS and SLIPS_AUDIT dropped", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed } = addCandidate();
    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    const later = addClaimed({ id: "later", lockedAt: at("2026-10-07T06:00:10Z") });
    await applyRtLockToClaimedJob(later.claimed, at("2026-10-07T06:00:30Z"));

    expect(later.row.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
    expect(later.row.resultData.rtLockSkipped).toMatchObject({ stage: "CLAIM", lockJobId: "manual-1", dropped: ["PALMS", "SLIPS_AUDIT"] });
  });

  test("a promoted SCHEDULED job works the same way, and the trigger is recorded", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate({ triggerType: "SCHEDULED" });

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.resultData.rtLock.promotedFromTriggerType).toBe("SCHEDULED");
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
  });

  test("a Complete meeting counts: MEETING_COMPLETE with a PALMS receipt promotes", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate({ receipts: { PALMS: RECEIPTS_OK.PALMS } });
    const complete: DownloadResult = { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M };

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", complete]]));

    expect(row.resultData.rtLock).toMatchObject({ role: "PROMOTED", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M });
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
  });

  test("a retry that skipped Slips Audit as already fetched keeps the stamp an earlier attempt persisted on the row", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate();
    row.resultData = { ...row.resultData, rtLock: { v: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" } }; // partial stamp, no meetingDate yet
    // processJob only skips a report as "already fetched" when that earlier download began at or
    // after the cutoff; it records when, on the placeholder.
    const placeholder = alreadyFetched("SLIPS_AUDIT", "2026-10-06T16:30:00Z");

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", placeholder]]));

    expect(row.resultData.rtLock).toMatchObject({ meetingDate: M, role: "PROMOTED", slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
  });

  // The review scenario (finding: promotion could lock PALMS fetched BEFORE the cutoff).
  //   (1) A [PALMS,SPONSOR,SLIPS_AUDIT,VISITOR] job is claimed at 15:30Z (21:00 IST). PALMS imports (a
  //       history success row AND a PALMS success receipt exist), Slips Audit fails, the job is rescheduled.
  //   (2) The RT_LOCK job fails on every attempt.
  //   (3) The retry is claimed at 16:40Z, inside the window with no lock, so it is a candidate. processJob
  //       must NOT carry the 21:00 IST PALMS read over as "already fetched" (it re-fetches it, see
  //       rt-lock-process-job.test.ts); if a placeholder reaches promotion anyway, promotion must refuse it.
  //   (4) Slips Audit is read strictly and stamped for M, so with the old PALMS receipt still success:true
  //       every other proof line up, and the row used to be promoted with a PALMS that predates 21:30 IST.
  describe("a PALMS read from before the cutoff must never become the lock", () => {
    const preCutoffPalmsReceipt = { PALMS: RECEIPTS_OK.PALMS, SLIPS_AUDIT: RECEIPTS_OK.SLIPS_AUDIT };

    test("PALMS skipped as already fetched from a pre-cutoff read (15:30Z) + a fresh Slips Audit: NOT promoted, no effective lock, warned", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ receipts: preCutoffPalmsReceipt });

      await handleJobResult(claimed, resultsOf([["PALMS", alreadyFetched("PALMS", "2026-10-06T15:30:00Z")], ["SLIPS_AUDIT", slipsImported()]]));

      expect(row.status).toBe("COMPLETED"); // the job itself still completes
      expect(row.resultData.rtLock?.meetingDate).toBeUndefined(); // no lock marker at all
      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
      expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
      expect(fakeDb.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(fakeDb.prisma.$executeRaw).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        "R&T lock not promoted: a report was carried over from before the cutoff",
        expect.objectContaining({ jobId: "manual-1", meetingDate: M, reportTypes: ["PALMS"] }),
      );
    });

    test("a placeholder that carries no read time cannot be shown to be fresh: NOT promoted (fail closed)", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ receipts: preCutoffPalmsReceipt });
      const bare: DownloadResult = { success: true, reportType: "PALMS", htmlContent: "(already fetched)" };

      await handleJobResult(claimed, resultsOf([["PALMS", bare], ["SLIPS_AUDIT", slipsImported()]]));

      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
      expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    });

    test("the same for Slips Audit: a pre-cutoff read carried over as already fetched is not promoted", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate();
      row.resultData = { ...row.resultData, rtLock: { v: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" } };

      await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", alreadyFetched("SLIPS_AUDIT", "2026-10-06T15:59:59.999Z")]]));

      expect(row.resultData.rtLock?.meetingDate).toBeUndefined();
      expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    });

    test("after the refusal the next job may still import both, and is again a candidate", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed } = addCandidate({ receipts: preCutoffPalmsReceipt });
      await handleJobResult(claimed, resultsOf([["PALMS", alreadyFetched("PALMS", "2026-10-06T15:30:00Z")], ["SLIPS_AUDIT", slipsImported()]]));

      const next = addClaimed({ id: "next", lockedAt: at("2026-10-06T17:00:00Z") });
      await applyRtLockToClaimedJob(next.claimed, at("2026-10-06T17:00:05Z"));

      expect(next.row.reportTypes).toEqual(ALL4);
      expect(next.claimed.rtLockTarget).toBe(M);
    });

    test("control: a placeholder from a read that began at the cutoff or later (a failed first attempt, a retry) IS promoted", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate();

      await handleJobResult(claimed, resultsOf([["PALMS", alreadyFetched("PALMS", "2026-10-06T16:00:00.000Z")], ["SLIPS_AUDIT", slipsImported()]]));

      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
      expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M))?.id).toBe("manual-1");
    });

    test("a placeholder for a report type the job does not carry is irrelevant", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      // Slips-only job: PALMS is not part of it, so a stray stale PALMS placeholder cannot block it.
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT", "SPONSOR"], receipts: { SLIPS_AUDIT: RECEIPTS_OK.SLIPS_AUDIT } });

      await handleJobResult(claimed, resultsOf([["PALMS", alreadyFetched("PALMS", "2026-10-06T15:30:00Z")], ["SLIPS_AUDIT", slipsImported()]]));

      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
    });
  });

  test("7. a PALMS receipt that is false: the marker is written, it is NOT effective, a warning says why, and later slips imports stay allowed", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate({
      receipts: { PALMS: { v: 1, payloadHash: "p", result: { success: false } }, SLIPS_AUDIT: RECEIPTS_OK.SLIPS_AUDIT },
    });

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.status).toBe("COMPLETED");
    expect(row.resultData.rtLock).toMatchObject({ meetingDate: M, role: "PROMOTED" });
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
    expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      "R&T lock not promoted: the job's proof is incomplete",
      expect.objectContaining({ jobId: "manual-1", meetingDate: M, gaps: expect.arrayContaining(["no successful PALMS import receipt"]) }),
    );

    // so the next job may still import Slips Audit and PALMS, and is again a candidate
    const next = addClaimed({ id: "next", lockedAt: at("2026-10-06T17:00:00Z") });
    await applyRtLockToClaimedJob(next.claimed, at("2026-10-06T17:00:05Z"));
    expect(next.row.reportTypes).toEqual(ALL4);
    expect(next.claimed.rtLockTarget).toBe(M);
  });

  test("a job that did not import Slips Audit for M (it read another meeting) is not promoted", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate();

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported("2026-09-30")]]));

    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
    expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
  });

  test("a job without SLIPS_AUDIT (PALMS + SPONSOR) never becomes the lock: no marker at all", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const types: BniReportType[] = ["PALMS", "SPONSOR"];
    const { claimed, row } = addCandidate({ types });

    await handleJobResult(claimed, resultsOf(types.map((t): [BniReportType, DownloadResult] => [t, palmsOk()])));

    expect(row.status).toBe("COMPLETED");
    expect(row.resultData.rtLock).toBeUndefined();
    expect(fakeDb.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(fakeDb.prisma.$executeRaw).not.toHaveBeenCalled();
  });

  // DECISION (owner, 2026-10-06): "If the lock job has not succeeded, the first successful run with
  // SLIPS_AUDIT for that meeting after the cutoff BECOMES the lock." PALMS is part of that proof only
  // when the run itself imported PALMS.
  describe("the first successful run containing SLIPS_AUDIT becomes the lock (PALMS only counts if the run imported it)", () => {
    const slipsOnlyReceipts = { SLIPS_AUDIT: RECEIPTS_OK.SLIPS_AUDIT };

    test("a [SLIPS_AUDIT]-only manual run becomes the lock: PROMOTED, palmsRequired false, effective from its completedAt", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: slipsOnlyReceipts });

      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", slipsImported()]]));

      expect(row.status).toBe("COMPLETED");
      expect(row.resultData.rtLock).toMatchObject({ meetingDate: M, role: "PROMOTED", palmsRequired: false, slipsMeetingDate: M, slipsOutcome: "IMPORTED" });
      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
      const lock = await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M);
      expect(lock).toMatchObject({ id: "manual-1", triggerType: "MANUAL" });
      expect(lock?.completedAt.toISOString()).toBe("2026-10-06T16:50:00.000Z");
      expect(logger.info).toHaveBeenCalledWith("R&T lock promoted", expect.objectContaining({ jobId: "manual-1", meetingDate: M }));
    });

    test("after a Slips-Audit-only lock, later PALMS and Slips Audit fetches are dropped (nothing after the lock changes the R&T data)", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: slipsOnlyReceipts });
      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", slipsImported()]]));

      const later = addClaimed({ id: "later", lockedAt: at("2026-10-06T17:10:00Z") });
      await applyRtLockToClaimedJob(later.claimed, at("2026-10-06T17:10:05Z"));

      expect(later.row.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
      expect(later.row.resultData.rtLockSkipped).toMatchObject({ stage: "CLAIM", lockJobId: "manual-1", dropped: ["PALMS", "SLIPS_AUDIT"] });
    });

    test("[SLIPS_AUDIT, SPONSOR] (no PALMS) promotes too; a job that carries PALMS records palmsRequired true", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const noPalms = addCandidate({ id: "no-palms", types: ["SLIPS_AUDIT", "SPONSOR"], receipts: slipsOnlyReceipts });
      await handleJobResult(noPalms.claimed, resultsOf([["SLIPS_AUDIT", slipsImported()]]));
      expect(noPalms.row.resultData.rtLock.palmsRequired).toBe(false);
      expect(isEffectiveRtLockRow(noPalms.row.resultData, M)).toBe(true);

      fakeDb.reset();
      fakeDb.state.jobs.push(rtLockJob({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") }));
      const withPalms = addCandidate({ id: "with-palms" });
      await handleJobResult(withPalms.claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));
      expect(withPalms.row.resultData.rtLock.palmsRequired).toBe(true);
      expect(isEffectiveRtLockRow(withPalms.row.resultData, M)).toBe(true);
    });

    test("a Slips-Audit-only run that read a Complete meeting becomes the lock without importing anything", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: {} });
      const complete: DownloadResult = { success: true, reportType: "SLIPS_AUDIT", slipsOutcome: "MEETING_COMPLETE", slipsMeetingDate: M };

      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", complete]]));

      expect(row.resultData.rtLock).toMatchObject({ role: "PROMOTED", palmsRequired: false, slipsOutcome: "MEETING_COMPLETE" });
      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
    });

    test("a Slips-Audit-only run without the Slips Audit import receipt is NOT effective (proof is the app's receipt, not the download)", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: {} });

      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", slipsImported()]]));

      expect(row.resultData.rtLock).toMatchObject({ role: "PROMOTED", palmsRequired: false });
      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
      expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
      expect(logger.warn).toHaveBeenCalledWith(
        "R&T lock not promoted: the job's proof is incomplete",
        expect.objectContaining({ gaps: ["no successful Slips Audit import receipt and the meeting is not marked Complete"] }),
      );
    });

    test("a Slips-Audit-only run that read another meeting's Draft row is not the lock", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: slipsOnlyReceipts });

      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", slipsImported("2026-09-30")]]));

      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
      expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    });

    test("a Slips-Audit-only run claimed before the cutoff is not the lock (the attempt rule is unchanged)", async () => {
      vi.setSystemTime(at("2026-10-06T16:05:00Z"));
      const { claimed, row } = addCandidate({ types: ["SLIPS_AUDIT"], receipts: slipsOnlyReceipts, lockedAt: at("2026-10-06T15:55:00Z") });

      await handleJobResult(claimed, resultsOf([["SLIPS_AUDIT", slipsImported()]]));

      expect(row.resultData.rtLock).toBeUndefined();
    });

    test("a job with PALMS whose PALMS receipt is missing is still not the lock (palmsRequired follows the job's own types)", async () => {
      vi.setSystemTime(at("2026-10-06T16:50:00Z"));
      const { claimed, row } = addCandidate({ receipts: slipsOnlyReceipts });

      await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

      expect(row.resultData.rtLock).toMatchObject({ role: "PROMOTED", palmsRequired: true });
      expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
    });
  });

  test("8a. should-fix 4: first claim 15:55Z (before the cutoff), retried with claim lockedAt 16:05Z, then success: promoted", async () => {
    vi.setSystemTime(at("2026-10-06T16:12:00Z"));
    const { claimed, row } = addCandidate({ lockedAt: at("2026-10-06T16:05:00Z") });
    row.startedAt = at("2026-10-06T15:55:00Z"); // startedAt is COALESCEd at the FIRST claim; it must not matter

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
  });

  test("8b. should-fix 4: an attempt claimed at 15:55Z (before the cutoff) that completes at 16:05Z is NOT promoted, whatever target it carries", async () => {
    vi.setSystemTime(at("2026-10-06T16:05:00Z"));
    const { claimed, row } = addCandidate({ lockedAt: at("2026-10-06T15:55:00Z") });

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.status).toBe("COMPLETED");
    expect(row.resultData.rtLock).toBeUndefined();
    expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
  });

  test("a job that finishes after the meeting day ended is not promoted", async () => {
    vi.setSystemTime(at("2026-10-07T18:30:01Z"));
    const { claimed, row } = addCandidate({ lockedAt: at("2026-10-07T18:29:00Z") });

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.resultData.rtLock).toBeUndefined();
  });

  test("a job that was not marked as a candidate at claim (no target) is completed as before", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate({ target: null });

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.status).toBe("COMPLETED");
    expect(row.resultData.rtLock).toBeUndefined();
  });

  test("9. two promotions in sequence: the second one finds the lock and writes no marker", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const first = addCandidate({ id: "first" });
    await handleJobResult(first.claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    vi.setSystemTime(at("2026-10-06T16:55:00Z"));
    const second = addCandidate({ id: "second", lockedAt: at("2026-10-06T16:45:00Z") }); // claimed before `first` finished
    await handleJobResult(second.claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(second.row.status).toBe("COMPLETED");
    expect(second.row.resultData.rtLock).toBeUndefined();
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M))?.id).toBe("first");
  });

  test("if the promotion transaction fails the job is still completed, without a marker, and the failure is logged", async () => {
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const { claimed, row } = addCandidate();
    fakeDb.prisma.$transaction.mockRejectedValueOnce(new Error("serialization failure"));

    await handleJobResult(claimed, resultsOf([["PALMS", palmsOk()], ["SLIPS_AUDIT", slipsImported()]]));

    expect(row.status).toBe("COMPLETED");
    expect(row.resultData.rtLock).toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith("R&T lock promotion failed; attempting fenced plain completion", expect.objectContaining({ jobId: "manual-1", error: "serialization failure" }));
  });
});
