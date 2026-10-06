import * as dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

import { config } from "./config";
import { logger } from "./utils/logger";
import { prisma } from "./db/prisma";
import { claimNextJob, releaseStaleJobs } from "./queue/poller";
import { processJob, handleJobResult } from "./queue/processor";
import { evaluateSchedules } from "./queue/scheduler";
import { reconcileChaptersWithCredentials } from "./queue/reconcile";
import { pollChapterProvisioningNotifications } from "./queue/chapter-provisioning-notifications";
import { applyRtLockToClaimedJob, ensureRtLockJobs, computeClaimGate, computeIdleSleepMs } from "./queue/rt-lock";
import { runLoopIteration, type LoopDeps } from "./queue/main-loop";
import { BrowserManager } from "./browser/manager";
import { createShutdownHandler } from "./shutdown-handler";

const browserManager = new BrowserManager();
let currentJobPromise: Promise<unknown> | null = null;

const shutdownHandler = createShutdownHandler({
  getCurrentJobPromise: () => currentJobPromise,
  browserCleanup: () => browserManager.cleanup(),
  dbDisconnect: () => prisma.$disconnect(),
  logger,
  exit: (code) => process.exit(code),
});

async function main(): Promise<void> {
  logger.info("BNI Fetch Worker starting", {
    workerId: config.workerId,
    buildVersion: config.buildVersion,
    pollInterval: config.pollIntervalMs,
    rtLockQuietMs: config.rtLockQuietMs,
  });

  // The durable provisioning outbox is independent of browser startup. Its
  // bounded poller handles its own failures and rate limit, so it cannot stop
  // ordinary BNI fetch work.
  await pollChapterProvisioningNotifications();

  // Initialize browser
  await browserManager.initialize();

  // Initial reconciliation on worker boot
  await reconcileChaptersWithCredentials();

  // Main polling loop. Each iteration isolates its steps (see queue/main-loop.ts):
  // the R&T lock steps run first and a failure in housekeeping can no longer skip
  // the claim or trigger a browser crash recovery.
  const loopDeps: LoopDeps = {
    now: () => new Date(),
    pollIntervalMs: config.pollIntervalMs,
    releaseStaleJobs,
    ensureRtLockJobs,
    computeClaimGate,
    pollChapterProvisioningNotifications,
    reconcileChaptersWithCredentials,
    evaluateSchedules,
    claimNextJob,
    applyRtLockToClaimedJob,
    computeIdleSleepMs,
    processJob: (job) => processJob(job, browserManager),
    handleJobResult,
    setCurrentJob: (promise) => {
      currentJobPromise = promise;
    },
    markJobCompleted: () => browserManager.markJobCompleted(),
    handleCrash: () => browserManager.handleCrash(),
    sleep,
  };

  while (!shutdownHandler.isShuttingDown) {
    try {
      await runLoopIteration(loopDeps);
    } catch (error) {
      // runLoopIteration isolates every step; reaching here means something
      // unexpected (for example the sleep itself). Never let it kill the loop.
      currentJobPromise = null;
      logger.error("Unexpected error in main loop", {
        error: error instanceof Error ? error.message : String(error),
      });
      await sleep(config.pollIntervalMs);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Handle shutdown signals
process.on("SIGTERM", shutdownHandler.shutdown);
process.on("SIGINT", shutdownHandler.shutdown);

// Handle uncaught errors
process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", { error: error.message, stack: error.stack });
  shutdownHandler.shutdown();
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled rejection", {
    reason: reason instanceof Error ? reason.message : String(reason),
  });
});

// Start the worker
main().catch((error) => {
  logger.error("Fatal error", { error: error.message });
  process.exit(1);
});
