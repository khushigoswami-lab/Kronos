import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
//
// MF4 — the lock-critical steps of the main loop must not be blocked by an
// unrelated housekeeping failure. Before this change, one try/catch wrapped
// release -> provisioning -> reconcile -> evaluateSchedules -> claim, so any
// throw skipped the claim, called browserManager.handleCrash() and slept.
import { vi, describe, test, expect, beforeEach, type Mock } from "vitest";

vi.mock("../db/prisma", () => ({ prisma: {} }));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from "../utils/logger";
import { runLoopIteration, safeStep, type LoopDeps } from "../queue/main-loop";
import type { ClaimedJob } from "../queue/poller";

/** LoopDeps with every function replaced by its vitest mock, so tests can read `.mock.calls`. */
type MockedDeps = {
  [K in keyof LoopDeps]: LoopDeps[K] extends (...args: infer A) => infer R ? Mock<(...args: A) => R> : LoopDeps[K];
};

const NOW = new Date("2026-10-06T16:00:00.500Z");
const POLL = 30_000;

function makeDeps(overrides: Partial<LoopDeps> = {}) {
  const calls: string[] = [];
  const track = <T>(name: string, value: T) =>
    vi.fn(async () => {
      calls.push(name);
      return value;
    });
  const deps = {
    now: vi.fn(() => NOW),
    pollIntervalMs: POLL,
    releaseStaleJobs: track("releaseStaleJobs", 0),
    ensureRtLockJobs: track("ensureRtLockJobs", 0),
    computeClaimGate: track<"ALL" | "RT_LOCK_ONLY">("computeClaimGate", "RT_LOCK_ONLY"),
    pollChapterProvisioningNotifications: track("provisioning", undefined),
    reconcileChaptersWithCredentials: track("reconcile", undefined),
    evaluateSchedules: track("evaluateSchedules", undefined),
    claimNextJob: track<ClaimedJob | null>("claimNextJob", null),
    applyRtLockToClaimedJob: track<"RUN" | "DONE">("applyRtLockToClaimedJob", "RUN"),
    computeIdleSleepMs: track("computeIdleSleepMs", 12_345),
    processJob: track("processJob", { success: true, results: new Map() }),
    handleJobResult: track("handleJobResult", undefined),
    setCurrentJob: vi.fn(),
    markJobCompleted: vi.fn(),
    handleCrash: track("handleCrash", undefined),
    sleep: track("sleep", undefined),
    ...overrides,
  } as unknown as MockedDeps;
  return { deps, calls };
}

const JOB = capturedClaim({ id: "job-1", chapterId: "c1", reportTypes: ["PALMS"], chapter: { name: "Kronos" }, lockedBy: "synthetic-worker", lockedAt: NOW, attempts: 1 }) as unknown as ClaimedJob;

beforeEach(() => vi.clearAllMocks());

describe("runLoopIteration — order and isolation (MF4)", () => {
  test("runs the lock-critical steps first, right after releasing stale jobs, then housekeeping, then claims", async () => {
    const { deps, calls } = makeDeps();
    await runLoopIteration(deps);
    expect(calls.slice(0, 7)).toEqual([
      "releaseStaleJobs",
      "ensureRtLockJobs",
      "computeClaimGate",
      "provisioning",
      "reconcile",
      "evaluateSchedules",
      "claimNextJob",
    ]);
  });

  test.each([
    ["releaseStaleJobs"],
    ["pollChapterProvisioningNotifications"],
    ["reconcileChaptersWithCredentials"],
    ["evaluateSchedules"],
  ] as const)("a throwing %s does not stop ensureRtLockJobs / claimNextJob and does not trigger handleCrash", async (step) => {
    const { deps } = makeDeps({ [step]: vi.fn(async () => { throw new Error(`${step} exploded`); }) } as Partial<LoopDeps>);
    await runLoopIteration(deps);

    expect(deps.ensureRtLockJobs).toHaveBeenCalled();
    expect(deps.claimNextJob).toHaveBeenCalledTimes(1);
    expect(deps.handleCrash).not.toHaveBeenCalled();
    const logged = vi.mocked(logger.error).mock.calls.find(([m, ctx]) => m === "Main loop step failed" && (ctx as { error: string }).error.includes(`${step} exploded`));
    expect(logged).toBeDefined();
  });

  test("when computeClaimGate throws the claim falls back to ALL", async () => {
    const { deps } = makeDeps({ computeClaimGate: vi.fn(async () => { throw new Error("gate down"); }) });
    await runLoopIteration(deps);
    expect(deps.claimNextJob).toHaveBeenCalledWith("ALL");
  });

  test("when ensureRtLockJobs throws the claim still happens with the computed gate", async () => {
    const { deps } = makeDeps({ ensureRtLockJobs: vi.fn(async () => { throw new Error("lock ensure down"); }) });
    await runLoopIteration(deps);
    expect(deps.claimNextJob).toHaveBeenCalledWith("RT_LOCK_ONLY");
    expect(deps.handleCrash).not.toHaveBeenCalled();
  });

  test("ensureRtLockJobs and computeClaimGate share one clock reading taken just before them", async () => {
    const { deps } = makeDeps();
    await runLoopIteration(deps);
    expect(deps.ensureRtLockJobs).toHaveBeenCalledWith(NOW);
    expect(deps.computeClaimGate).toHaveBeenCalledWith(NOW);
  });
});

describe("runLoopIteration — idle and job handling", () => {
  test("with no job it sleeps for the computed idle time (clamped to the next lock event)", async () => {
    const { deps } = makeDeps();
    await runLoopIteration(deps);
    expect(deps.computeIdleSleepMs).toHaveBeenCalledWith(NOW, POLL);
    expect(deps.sleep).toHaveBeenCalledWith(12_345);
    expect(deps.processJob).not.toHaveBeenCalled();
  });

  test("if the idle-sleep calculation fails it sleeps for the plain poll interval", async () => {
    const { deps } = makeDeps({ computeIdleSleepMs: vi.fn(async () => { throw new Error("boom"); }) });
    await runLoopIteration(deps);
    expect(deps.sleep).toHaveBeenCalledWith(POLL);
  });

  test("with a job it processes it, handles the result and does not sleep", async () => {
    const result = { success: true, results: new Map() };
    const { deps } = makeDeps({
      claimNextJob: vi.fn(async () => JOB),
      processJob: vi.fn(async () => result),
    });
    await runLoopIteration(deps);

    expect(deps.processJob).toHaveBeenCalledWith(JOB);
    expect(deps.handleJobResult).toHaveBeenCalledWith(JOB, result);
    expect(deps.markJobCompleted).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
    // shutdown tracking: the in-flight promise is published, then cleared
    expect(deps.setCurrentJob.mock.calls.map((c) => (c[0] === null ? "cleared" : "set"))).toEqual(["set", "cleared"]);
  });

  test("an error while PROCESSING a job is the only thing that calls handleCrash, then backs off", async () => {
    const { deps } = makeDeps({
      claimNextJob: vi.fn(async () => JOB),
      processJob: vi.fn(async () => { throw new Error("browser died"); }),
    });
    await runLoopIteration(deps);

    expect(deps.handleCrash).toHaveBeenCalledTimes(1);
    expect(deps.handleJobResult).not.toHaveBeenCalled();
    expect(deps.markJobCompleted).not.toHaveBeenCalled();
    expect(deps.sleep).toHaveBeenCalledTimes(1);
    // The crash back-off never exceeds the poll interval.
    expect(deps.sleep.mock.calls[0][0]).toBeLessThanOrEqual(POLL);
    // The in-flight promise is always cleared.
    expect(deps.setCurrentJob).toHaveBeenLastCalledWith(null);
  });

  test("a failing handleCrash itself is swallowed", async () => {
    const { deps } = makeDeps({
      claimNextJob: vi.fn(async () => JOB),
      processJob: vi.fn(async () => { throw new Error("browser died"); }),
      handleCrash: vi.fn(async () => { throw new Error("cleanup failed too"); }),
    });
    await expect(runLoopIteration(deps)).resolves.toBeUndefined();
  });
});

describe("runLoopIteration — the R&T lock claim filter (T3)", () => {
  test("a claimed job goes through the lock filter, with the loop clock, before it is processed", async () => {
    const { deps, calls } = makeDeps({ claimNextJob: vi.fn(async () => { calls.push("claimNextJob"); return JOB; }) });
    await runLoopIteration(deps);

    expect(deps.applyRtLockToClaimedJob).toHaveBeenCalledWith(JOB, NOW);
    expect(calls.indexOf("applyRtLockToClaimedJob")).toBeGreaterThan(calls.indexOf("claimNextJob"));
    expect(calls.indexOf("applyRtLockToClaimedJob")).toBeLessThan(calls.indexOf("processJob"));
    expect(deps.processJob).toHaveBeenCalledWith(JOB);
  });

  test("DONE (completed with nothing left, or expired): the job is not processed, no browser work, no crash handling, no sleep", async () => {
    const { deps } = makeDeps({
      claimNextJob: vi.fn(async () => JOB),
      applyRtLockToClaimedJob: vi.fn(async () => "DONE" as const),
    });
    await runLoopIteration(deps);

    expect(deps.processJob).not.toHaveBeenCalled();
    expect(deps.handleJobResult).not.toHaveBeenCalled();
    expect(deps.markJobCompleted).not.toHaveBeenCalled();
    expect(deps.handleCrash).not.toHaveBeenCalled();
    expect(deps.sleep).not.toHaveBeenCalled(); // the next iteration claims the next job straight away
  });

  test("no claimed job: the filter is not called", async () => {
    const { deps } = makeDeps();
    await runLoopIteration(deps);
    expect(deps.applyRtLockToClaimedJob).not.toHaveBeenCalled();
  });

  test("a filter failure fails closed: the job is NOT run unfiltered, it fails this attempt through the normal retry path, and the browser is left alone", async () => {
    const { deps } = makeDeps({
      claimNextJob: vi.fn(async () => JOB),
      applyRtLockToClaimedJob: vi.fn(async () => { throw new Error("lock lookup down"); }),
    });
    await runLoopIteration(deps);

    expect(deps.processJob).not.toHaveBeenCalled();
    expect(deps.handleCrash).not.toHaveBeenCalled();
    expect(deps.handleJobResult).toHaveBeenCalledTimes(1);
    const [job, result] = deps.handleJobResult.mock.calls[0] as [ClaimedJob, { success: boolean; error?: string }];
    expect(job).toBe(JOB);
    expect(result.success).toBe(false);
    expect(result.error).toContain("lock lookup down");
    expect(logger.error).toHaveBeenCalledWith("RT lock claim filter failed; job not run", expect.objectContaining({ jobId: "job-1", error: "lock lookup down" }));
  });
});

describe("safeStep", () => {
  test("returns the value on success", async () => {
    await expect(safeStep("x", async () => 7, 0)).resolves.toBe(7);
  });

  test("returns the fallback and logs the step name and message on failure", async () => {
    await expect(safeStep("my-step", async () => { throw new Error("kaput"); }, "fallback")).resolves.toBe("fallback");
    expect(logger.error).toHaveBeenCalledWith("Main loop step failed", { step: "my-step", error: "kaput" });
  });
});
