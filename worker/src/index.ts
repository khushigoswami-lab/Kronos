import * as dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

import { config } from "./config";
import { logger } from "./utils/logger";
import { prisma } from "./db/prisma";
import { claimNextJob, releaseStaleJobs } from "./queue/poller";
import { processJob, handleJobResult } from "./queue/processor";
import { evaluateSchedules } from "./queue/scheduler";
import { BrowserManager } from "./browser/manager";

const browserManager = new BrowserManager();
let isShuttingDown = false;

async function main(): Promise<void> {
  logger.info("BNI Fetch Worker starting", {
    workerId: config.workerId,
    pollInterval: config.pollIntervalMs,
  });

  // Initialize browser
  await browserManager.initialize();

  // Main polling loop
  while (!isShuttingDown) {
    try {
      // Release any stale jobs (from crashed workers)
      await releaseStaleJobs();

      // Evaluate schedules and create jobs if needed
      await evaluateSchedules();

      // Try to claim a job
      const job = await claimNextJob();

      if (job) {
        logger.info("Processing job", {
          jobId: job.id,
          chapterId: job.chapterId,
          chapterName: job.chapter.name,
          reportTypes: job.reportTypes,
        });

        // Process the job
        const result = await processJob(job, browserManager);

        // Handle the result (complete or reschedule)
        await handleJobResult(job, result);

        // Mark job as completed for browser recycling
        browserManager.markJobCompleted();
      } else {
        // No job available, wait before polling again
        await sleep(config.pollIntervalMs);
      }
    } catch (error) {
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

async function shutdown(): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  logger.info("Shutting down worker");

  // Clean up browser
  await browserManager.cleanup();

  // Disconnect from database
  await prisma.$disconnect();

  logger.info("Worker shutdown complete");
  process.exit(0);
}

// Handle shutdown signals
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Handle uncaught errors
process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", { error: error.message, stack: error.stack });
  shutdown();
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
