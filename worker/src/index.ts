import * as dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

import { config } from "./config";
import { logger } from "./utils/logger";
import { prisma } from "./db/prisma";
import {
  claimNextJob,
  releaseStaleJobs,
  rescheduleJob,
  decideCutoffWindowAction,
  computeRescheduleAfterWindow,
} from "./queue/poller";
import { processJob, handleJobResult } from "./queue/processor";
import { evaluateSchedules } from "./queue/scheduler";
import { reconcileChaptersWithCredentials } from "./queue/reconcile";
import { pollChapterProvisioningNotifications } from "./queue/chapter-provisioning-notifications";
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
    pollInterval: config.pollIntervalMs,
  });

  // The durable provisioning outbox is independent of browser startup. Its
  // bounded poller handles its own failures and rate limit, so it cannot stop
  // ordinary BNI fetch work.
  await pollChapterProvisioningNotifications();

  // Initialize browser
  await browserManager.initialize();

  // Initial reconciliation on worker boot
  await reconcileChaptersWithCredentials();

  // Main polling loop
  while (!shutdownHandler.isShuttingDown) {
    try {
      // Release any stale jobs (from crashed workers)
      await releaseStaleJobs();

      await pollChapterProvisioningNotifications();

      // Reconcile chapters with credentials (auto-healing)
      await reconcileChaptersWithCredentials();

      // Evaluate schedules and create jobs if needed
      await evaluateSchedules();

      // Try to claim a job
      const job = await claimNextJob();

      if (job) {
        // R14 / MR-B — post-cutoff guard. Even if a non-SLIPS_AUDIT job was
        // queued just BEFORE cutoff, if we are now INSIDE the cutoff window
        // we must not execute it (would pull post-cutoff slip edits and
        // corrupt this week's scoring snapshot). Reschedule past the window.
        const now = new Date();
        const action = decideCutoffWindowAction(now, job);
        if (action === "reschedule") {
          const rescheduledFor = computeRescheduleAfterWindow(now, {
            meetingDay: job.chapter.meetingDay as never,
            timezone: job.chapter.timezone,
            slipCutoffDayOffset: job.chapter.slipCutoffDayOffset,
            slipCutoffTimeOfDay: job.chapter.slipCutoffTimeOfDay,
          });
          const delayMs = Math.max(0, rescheduledFor.getTime() - now.getTime());
          await rescheduleJob(job.id, delayMs);
          logger.info("Cutoff window: rescheduling non-SLIPS_AUDIT job until window closes", {
            jobId: job.id,
            chapterId: job.chapterId,
            reportTypes: job.reportTypes,
            triggerType: job.triggerType,
            rescheduledFor: rescheduledFor.toISOString(),
          });
          continue;
        }

        logger.info("Processing job", {
          jobId: job.id,
          chapterId: job.chapterId,
          chapterName: job.chapter.name,
          reportTypes: job.reportTypes,
        });

        // Process the job — track promise so shutdown can wait for completion
        const jobPromise = processJob(job, browserManager);
        currentJobPromise = jobPromise;
        const result = await jobPromise;
        currentJobPromise = null;

        // Handle the result (complete or reschedule)
        await handleJobResult(job, result);

        // Mark job as completed for browser recycling
        browserManager.markJobCompleted();
      } else {
        // No job available, wait before polling again
        await sleep(config.pollIntervalMs);
      }
    } catch (error) {
      currentJobPromise = null;
      logger.error("Error in main loop", {
        error: error instanceof Error ? error.message : String(error),
      });

      // Check if browser needs recovery
      try {
        await browserManager.handleCrash();
      } catch {
        // Ignore crash handling errors
      }

      // Wait before retrying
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
