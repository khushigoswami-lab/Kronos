/**
 * One iteration of the worker's main loop, with its dependencies injected so the
 * ordering and failure isolation can be tested (index.ts has import-time side
 * effects and cannot be imported by a test).
 *
 * MF4: the lock-critical steps run first and every step is isolated. Before this
 * change one try/catch wrapped release -> provisioning -> reconcile -> evaluate ->
 * claim, so a failure in any housekeeping step skipped the claim, ran
 * `browserManager.handleCrash()` and slept — exactly what must not happen at the
 * R&T cutoff. `handleCrash` is now reserved for errors while PROCESSING a job.
 */

import { logger } from "../utils/logger";
import type { ClaimedJob } from "./poller";
import type { ProcessResult } from "./processor";
import type { ClaimGate } from "./rt-lock";

export interface LoopDeps {
  now: () => Date;
  pollIntervalMs: number;
  releaseStaleJobs: () => Promise<unknown>;
  ensureRtLockJobs: (now: Date) => Promise<unknown>;
  computeClaimGate: (now: Date) => Promise<ClaimGate>;
  pollChapterProvisioningNotifications: () => Promise<unknown>;
  reconcileChaptersWithCredentials: () => Promise<unknown>;
  evaluateSchedules: () => Promise<unknown>;
  claimNextJob: (gate: ClaimGate) => Promise<ClaimedJob | null>;
  computeIdleSleepMs: (now: Date, pollMs: number) => Promise<number>;
  processJob: (job: ClaimedJob) => Promise<ProcessResult>;
  handleJobResult: (job: ClaimedJob, result: ProcessResult) => Promise<void>;
  /** Publishes the in-flight job so a shutdown can wait for it; null when none. */
  setCurrentJob: (promise: Promise<unknown> | null) => void;
  markJobCompleted: () => void;
  handleCrash: () => Promise<unknown>;
  sleep: (ms: number) => Promise<unknown>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs `fn`; on failure logs the step and returns `fallback` instead of throwing. */
export async function safeStep<T>(name: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    logger.error("Main loop step failed", { step: name, error: errorMessage(error) });
    return fallback;
  }
}

export async function runLoopIteration(deps: LoopDeps): Promise<void> {
  await safeStep("releaseStaleJobs", () => deps.releaseStaleJobs(), 0);

  // Lock-critical, before any housekeeping. One clock reading is shared by the
  // lock creation and the gate so they agree on which side of the cutoff we are.
  const now = deps.now();
  await safeStep("ensureRtLockJobs", () => deps.ensureRtLockJobs(now), undefined);
  // If the gate cannot be computed, claim normally; RT_LOCK wins on priority 1000 anyway.
  const gate = await safeStep<ClaimGate>("computeClaimGate", () => deps.computeClaimGate(now), "ALL");

  await safeStep("provisioning", () => deps.pollChapterProvisioningNotifications(), undefined);
  await safeStep("reconcile", () => deps.reconcileChaptersWithCredentials(), undefined);
  await safeStep("evaluateSchedules", () => deps.evaluateSchedules(), undefined);

  const job = await deps.claimNextJob(gate); // already catches its own errors and returns null

  if (!job) {
    const idleMs = await safeStep(
      "idleSleep",
      () => deps.computeIdleSleepMs(deps.now(), deps.pollIntervalMs),
      deps.pollIntervalMs,
    );
    await deps.sleep(idleMs);
    return;
  }

  try {
    logger.info("Processing job", {
      jobId: job.id,
      chapterId: job.chapterId,
      chapterName: job.chapter?.name,
      reportTypes: job.reportTypes,
    });

    // Track the promise so a shutdown can wait for the job to finish.
    const jobPromise = deps.processJob(job);
    deps.setCurrentJob(jobPromise);
    const result = await jobPromise;
    deps.setCurrentJob(null);

    await deps.handleJobResult(job, result);
    deps.markJobCompleted();
  } catch (error) {
    deps.setCurrentJob(null);
    logger.error("Error processing job", { jobId: job.id, error: errorMessage(error) });

    try {
      await deps.handleCrash();
    } catch {
      // Ignore crash handling errors
    }

    const backoffMs = await safeStep(
      "idleSleep",
      () => deps.computeIdleSleepMs(deps.now(), deps.pollIntervalMs),
      deps.pollIntervalMs,
    );
    await deps.sleep(Math.min(deps.pollIntervalMs, backoffMs));
  }
}
