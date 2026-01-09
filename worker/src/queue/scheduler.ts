import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import cronParser from "cron-parser";
import { BniReportType } from "@prisma/client";

export async function evaluateSchedules(): Promise<void> {
  const now = new Date();
  const dayOfMonth = now.getDate();

  // Get all enabled schedules that are due
  const schedules = await prisma.bniFetchSchedule.findMany({
    where: {
      isEnabled: true,
      OR: [{ nextScheduledAt: null }, { nextScheduledAt: { lte: now } }],
    },
    include: {
      chapter: {
        include: {
          bniCredential: true,
        },
      },
    },
  });

  for (const schedule of schedules) {
    // Skip if no credentials configured
    if (!schedule.chapter.bniCredential) {
      logger.warn("Schedule skipped - no credentials", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
      });
      continue;
    }

    // Determine which cron expression to use based on day of month
    let cronExpression: string;
    if (dayOfMonth <= 7) {
      cronExpression = schedule.earlyMonthCron;
    } else if (dayOfMonth <= 24) {
      cronExpression = schedule.midMonthCron;
    } else {
      cronExpression = schedule.lateMonthCron;
    }

    try {
      const interval = cronParser.parseExpression(cronExpression, {
        currentDate: now,
        tz: schedule.timezone,
      });

      // Check if we should run now
      const prevRun = interval.prev().toDate();
      const lastScheduled = schedule.lastScheduledAt;

      // If last scheduled is before the previous cron time, we missed a run
      if (!lastScheduled || lastScheduled < prevRun) {
        // Create a job for this schedule
        const reportTypes: BniReportType[] = [];
        if (schedule.autoFetchPalms) reportTypes.push("PALMS");
        if (schedule.autoFetchSponsor) reportTypes.push("SPONSOR");
        if (schedule.autoFetchSlipsAudit) reportTypes.push("SLIPS_AUDIT");

        if (reportTypes.length > 0) {
          await prisma.bniFetchJob.create({
            data: {
              chapterId: schedule.chapterId,
              reportTypes,
              status: "PENDING",
              priority: 0,
              triggeredBy: "SYSTEM",
              triggerType: "SCHEDULED",
            },
          });

          logger.info("Scheduled job created", {
            scheduleId: schedule.id,
            chapterId: schedule.chapterId,
            reportTypes,
          });
        }
      }

      // Calculate next run time
      const nextRun = interval.next().toDate();

      await prisma.bniFetchSchedule.update({
        where: { id: schedule.id },
        data: {
          lastScheduledAt: now,
          nextScheduledAt: nextRun,
        },
      });
    } catch (error) {
      logger.error("Error evaluating schedule", {
        scheduleId: schedule.id,
        cronExpression,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
