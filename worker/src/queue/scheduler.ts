import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import cronParser from "cron-parser";
import { BniReportType, MeetingDay } from "@prisma/client";
import {
  getMeetingDaysInRange,
  getSchedulingPhase,
  getFrequencyForPhase,
  calculateNextFetchTimeAligned,
  shouldFetchNow,
  type FrequencyConfig,
  type MeetingDay as MeetingDayType,
} from "../utils/meeting-schedule";

export async function evaluateSchedules(): Promise<void> {
  const now = new Date();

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

    try {
      // Use meeting-day-based scheduling if enabled, otherwise fall back to cron
      if (schedule.useMeetingDayScheduling) {
        await evaluateMeetingDaySchedule(schedule, now);
      } else {
        await evaluateCronSchedule(schedule, now);
      }
    } catch (error) {
      logger.error("Error evaluating schedule", {
        scheduleId: schedule.id,
        useMeetingDayScheduling: schedule.useMeetingDayScheduling,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Evaluate meeting-day-based schedule
 * Uses progressive frequency based on position relative to meeting days
 */
async function evaluateMeetingDaySchedule(
  schedule: {
    id: string;
    chapterId: string;
    autoFetchPalms: boolean;
    autoFetchSponsor: boolean;
    autoFetchSlipsAudit: boolean;
    lastScheduledAt: Date | null;
    frequencyConfig: unknown;
    chapter: {
      meetingDay: MeetingDay;
    };
  },
  now: Date
): Promise<void> {
  const meetingDay = schedule.chapter.meetingDay as MeetingDayType;

  // Get meeting days for current and next month (for boundary handling)
  const meetings = getMeetingDaysInRange(now, meetingDay);

  // Determine current phase based on proximity to NEXT meeting
  // Phases: default (24h), t_minus_3 (6h), t_minus_2 (4h), t_minus_1 (2h)
  const phase = getSchedulingPhase(now, meetings);

  // Get frequency for this phase (with optional custom config)
  const customConfig = schedule.frequencyConfig as Record<string, FrequencyConfig> | null;
  const frequency = getFrequencyForPhase(phase, customConfig);

  // Check if we should run now (based on lastScheduledAt)
  const shouldRun = shouldFetchNow(schedule.lastScheduledAt, frequency, now);

  if (shouldRun) {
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

      logger.info("Meeting-day scheduled job created", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        phase,
        frequency,
        reportTypes,
      });
    }

    // Calculate next run time:
    // - Default phase: midnight IST + small jitter
    // - Aggressive phases (T-3, T-2, T-1): interval-based with jitter
    const nextRun = calculateNextFetchTimeAligned(phase, frequency, now);

    await prisma.bniFetchSchedule.update({
      where: { id: schedule.id },
      data: {
        lastScheduledAt: now,
        nextScheduledAt: nextRun,
        lastSchedulingPhase: phase,
      },
    });

    logger.debug("Schedule updated", {
      scheduleId: schedule.id,
      phase,
      nextScheduledAt: nextRun.toISOString(),
    });
  }
}

/**
 * Evaluate legacy cron-based schedule
 * Uses three cron expressions based on day of month
 */
async function evaluateCronSchedule(
  schedule: {
    id: string;
    chapterId: string;
    earlyMonthCron: string;
    midMonthCron: string;
    lateMonthCron: string;
    timezone: string;
    autoFetchPalms: boolean;
    autoFetchSponsor: boolean;
    autoFetchSlipsAudit: boolean;
    lastScheduledAt: Date | null;
  },
  now: Date
): Promise<void> {
  const dayOfMonth = now.getDate();

  // Determine which cron expression to use based on day of month
  let cronExpression: string;
  if (dayOfMonth <= 7) {
    cronExpression = schedule.earlyMonthCron;
  } else if (dayOfMonth <= 24) {
    cronExpression = schedule.midMonthCron;
  } else {
    cronExpression = schedule.lateMonthCron;
  }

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

      logger.info("Cron scheduled job created", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        cronExpression,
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
}
