import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import { subMonths, format } from "date-fns";

const BACKFILL_MONTHS = 5;

/**
 * Reconcile chapters that have BNI credentials configured.
 * Ensures:
 * 1. Fetch schedule is enabled.
 * 2. Unvalidated credentials get an immediate VALIDATION job.
 * 3. Validated credentials that haven't fetched initial reports get CONNECT_INITIAL_FETCH and backfill.
 * 4. Stale/failed jobs from earlier worker versions are cleaned up.
 */
export async function reconcileChaptersWithCredentials(): Promise<void> {
  try {
    const chapters = await prisma.chapter.findMany({
      where: {
        bniCredential: { isNot: null },
      },
      include: {
        bniCredential: true,
        bniFetchSchedule: true,
      },
    });

    if (!chapters || chapters.length === 0) {
      return;
    }

    for (const chapter of chapters) {
      const cred = chapter.bniCredential;
      if (!cred) continue;

      // 1. Ensure fetch schedule is enabled
      if (!chapter.bniFetchSchedule || !chapter.bniFetchSchedule.isEnabled) {
        await prisma.bniFetchSchedule.upsert({
          where: { chapterId: chapter.id },
          create: {
            chapterId: chapter.id,
            isEnabled: true,
            useMeetingDayScheduling: true,
            autoFetchPalms: true,
            autoFetchSponsor: true,
            autoFetchSlipsAudit: true,
            autoImportReports: true,
            timezone: chapter.timezone || "Asia/Kolkata",
          },
          update: {
            isEnabled: true,
          },
        });
        logger.info("Reconciliation: enabled schedule for chapter", { chapterId: chapter.id });
      }

      // 2. Check for active (PENDING or PROCESSING) jobs
      const activeJob = await prisma.bniFetchJob.findFirst({
        where: {
          chapterId: chapter.id,
          status: { in: ["PENDING", "PROCESSING"] },
        },
      });

      if (activeJob) {
        continue;
      }

      // 3. If credentials are not validated:
      if (!cred.isValidated) {
        // Delete any old failed validation jobs so a fresh validation job can run
        await prisma.bniFetchJob.deleteMany({
          where: {
            chapterId: chapter.id,
            triggerType: "VALIDATION",
            status: "FAILED",
          },
        });

        await prisma.bniFetchJob.create({
          data: {
            chapterId: chapter.id,
            reportTypes: ["SPONSOR"],
            status: "PENDING",
            priority: 100,
            triggeredBy: "SYSTEM",
            triggerType: "VALIDATION",
          },
        });
        logger.info("Reconciliation: queued validation job for unvalidated credentials", { chapterId: chapter.id });
        continue;
      }

      // 4. Credentials ARE validated: check if PALMS has ever been fetched
      const palmsHistory = await prisma.bniFetchHistory.findFirst({
        where: {
          chapterId: chapter.id,
          reportType: "PALMS",
          success: true,
        },
      });

      if (!palmsHistory) {
        // Back off if a connect fetch was already queued in the last hour
        const recentConnectAttempt = await prisma.bniFetchJob.findFirst({
          where: {
            chapterId: chapter.id,
            triggerType: { in: ["CONNECT_INITIAL_FETCH", "CONNECT_BACKFILL"] },
            createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
          },
          select: { id: true },
        });
        if (recentConnectAttempt) {
          continue;
        }

        logger.info("Reconciliation: queuing full initial fetch for chapter with credentials", { chapterId: chapter.id });
        await prisma.bniFetchJob.create({
          data: {
            chapterId: chapter.id,
            reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"],
            status: "PENDING",
            priority: 100,
            triggeredBy: "SYSTEM",
            triggerType: "CONNECT_INITIAL_FETCH",
          },
        });

        const now = new Date();
        for (let i = 1; i <= BACKFILL_MONTHS; i++) {
          await prisma.bniFetchJob.create({
            data: {
              chapterId: chapter.id,
              reportTypes: ["PALMS", "SPONSOR"],
              reportMonth: format(subMonths(now, i), "yyyy-MM"),
              status: "PENDING",
              priority: 90,
              triggeredBy: "SYSTEM",
              triggerType: "CONNECT_BACKFILL",
            },
          });
        }
      }
    }
  } catch (err) {
    logger.error("Error during credential reconciliation", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
