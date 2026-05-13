import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import cronParser from "cron-parser";
import { BniReportType, MeetingDay } from "@prisma/client";
import {
  getMeetingDaysInRange,
  getSchedulingPhase,
  getFrequencyForPhase,
  calculateNextFetchTimeAligned,
  isAtT1EveningAnchor,
  type FrequencyConfig,
  type MeetingDay as MeetingDayType,
} from "../utils/meeting-schedule";
import { isInCutoffWindow, computeCutoffWindowStart } from "../utils/cutoff-window";

/**
 * Look-back window for de-duplicating the T-1 evening anchor. Chapters meet
 * weekly so 20h safely covers all T-1 evaluations within a single meeting cycle
 * without colliding with the previous week's anchor.
 */
const T1_ANCHOR_DEDUPE_WINDOW_MS = 20 * 60 * 60 * 1000;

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
    timezone: string;
    chapter: {
      meetingDay: MeetingDay;
      slipCutoffDayOffset: number;
      slipCutoffTimeOfDay: string;
    };
  },
  now: Date
): Promise<void> {
  const meetingDay = schedule.chapter.meetingDay as MeetingDayType;

  // Get meeting days for current and next month (for boundary handling)
  const meetings = getMeetingDaysInRange(now, meetingDay);

  // Determine current phase based on proximity to NEXT meeting
  // Phases: default (12h x2/day), t_minus_3 (6h), t_minus_2 (4h), t_minus_1 (2h)
  // Note: meeting day itself is t_minus_1 (daysUntilMeeting = 0 ≤ 1)
  const phase = getSchedulingPhase(now, meetings);

  // Get frequency for this phase (with optional custom config)
  const customConfig = schedule.frequencyConfig as Record<string, FrequencyConfig> | null;
  const frequency = getFrequencyForPhase(phase, customConfig);

  // R14: are we currently inside the chapter's cutoff window?
  // Window = [cutoff time on cutoff day, end of meeting day], chapter-tz.
  // Inside the window the *regular cadence* is restricted to SLIPS_AUDIT only;
  // PALMS / SPONSOR / CHAPTER_ROSTER / MEMBER_TRAINING are not fetched again
  // (their final value was locked by the T-1 anchor full fetch at cutoff).
  // The T-1 anchor block below still fires at the moment the window opens.
  const inCutoffWindow = isInCutoffWindow(now, {
    meetingDay: schedule.chapter.meetingDay as MeetingDayType,
    timezone: schedule.timezone,
    slipCutoffDayOffset: schedule.chapter.slipCutoffDayOffset,
    slipCutoffTimeOfDay: schedule.chapter.slipCutoffTimeOfDay,
  });

  // Build report types list
  const reportTypes: BniReportType[] = [];
  if (inCutoffWindow) {
    if (schedule.autoFetchSlipsAudit) reportTypes.push("SLIPS_AUDIT");
    // PALMS, SPONSOR, CHAPTER_ROSTER, MEMBER_TRAINING skipped during cutoff window.
    const skipped: BniReportType[] = [];
    if (schedule.autoFetchPalms) skipped.push("PALMS");
    if (schedule.autoFetchSponsor) skipped.push("SPONSOR");
    if (skipped.length > 0) {
      logger.debug("Skipping non-SLIPS_AUDIT reportTypes during cutoff window", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        skippedReportTypes: skipped,
      });
    }
  } else {
    if (schedule.autoFetchPalms) reportTypes.push("PALMS");
    if (schedule.autoFetchSponsor) reportTypes.push("SPONSOR");
    if (schedule.autoFetchSlipsAudit) reportTypes.push("SLIPS_AUDIT");
  }

  if (reportTypes.length > 0) {
    // Skip creation if a pending/processing job already covers these report types —
    // prevents duplicates when a retry is queued and the schedule window fires again.
    const existingJob = await prisma.bniFetchJob.findFirst({
      where: {
        chapterId: schedule.chapterId,
        status: { in: ["PENDING", "PROCESSING"] },
        reportTypes: { hasSome: reportTypes },
      },
    });

    // R14 MR-D: inside the cutoff window, once a SLIPS_AUDIT-touching job has
    // completed successfully (either the T-1 anchor or an earlier cadence
    // attempt), stop creating more cadence jobs for the rest of the window.
    // The anchor + the optional retry path handles failure; the cadence's job
    // is just belt-and-braces, and once the data is in, it's pointless to keep
    // polling BNI Connect every 2h for the rest of the cutoff window.
    let successfulJobInWindow = null;
    if (!existingJob && inCutoffWindow) {
      const windowStart = computeCutoffWindowStart(now, {
        meetingDay: schedule.chapter.meetingDay as MeetingDayType,
        timezone: schedule.timezone,
        slipCutoffDayOffset: schedule.chapter.slipCutoffDayOffset,
        slipCutoffTimeOfDay: schedule.chapter.slipCutoffTimeOfDay,
      });
      if (windowStart) {
        successfulJobInWindow = await prisma.bniFetchJob.findFirst({
          where: {
            chapterId: schedule.chapterId,
            status: "COMPLETED",
            reportTypes: { hasSome: ["SLIPS_AUDIT"] },
            createdAt: { gte: windowStart },
          },
        });
      }
    }

    if (existingJob) {
      logger.debug("Skipping job creation — active job already covers report types", {
        scheduleId: schedule.id,
        existingJobId: existingJob.id,
        reportTypes,
      });
    } else if (successfulJobInWindow) {
      logger.debug("Skipping job creation — successful SLIPS_AUDIT already completed in current cutoff window", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        successfulJobId: successfulJobInWindow.id,
      });
    } else {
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
  }

  // Belt-and-braces: guarantee a SLIPS_AUDIT fetch close to meeting time.
  // On T-1 day, at/after 21:30 chapter-local-time, ensure exactly one
  // SLIPS_AUDIT-typed job (alongside PALMS/SPONSOR when enabled) has been
  // queued — regardless of whether the regular 2h cadence succeeded earlier.
  // Fires at most once per T-1 day per chapter (deduped via triggerType + window).
  if (
    schedule.autoFetchSlipsAudit &&
    isAtT1EveningAnchor(
      now,
      schedule.chapter.meetingDay as MeetingDayType,
      schedule.timezone,
      {
        slipCutoffDayOffset: schedule.chapter.slipCutoffDayOffset,
        slipCutoffTimeOfDay: schedule.chapter.slipCutoffTimeOfDay,
      },
    )
  ) {
    const recentAnchor = await prisma.bniFetchJob.findFirst({
      where: {
        chapterId: schedule.chapterId,
        triggerType: "T1_EVENING_ANCHOR",
        createdAt: { gt: new Date(now.getTime() - T1_ANCHOR_DEDUPE_WINDOW_MS) },
      },
    });
    if (!recentAnchor) {
      const anchorReportTypes: BniReportType[] = ["SLIPS_AUDIT"];
      if (schedule.autoFetchPalms) anchorReportTypes.push("PALMS");
      if (schedule.autoFetchSponsor) anchorReportTypes.push("SPONSOR");
      await prisma.bniFetchJob.create({
        data: {
          chapterId: schedule.chapterId,
          reportTypes: anchorReportTypes,
          status: "PENDING",
          priority: 1,
          triggeredBy: "SYSTEM",
          triggerType: "T1_EVENING_ANCHOR",
        },
      });
      logger.info("T-1 evening anchor SLIPS_AUDIT job created", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        timezone: schedule.timezone,
        reportTypes: anchorReportTypes,
      });
    } else {
      logger.debug("T-1 evening anchor already fired in dedupe window", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        existingJobId: recentAnchor.id,
      });
    }
  }

  // Profile data reports: run on T-1 (meeting day + day before) and T+2 (2 days after)
  // Only create if not already pending/processing.
  //
  // R14: suppress the pre-meeting (CHAPTER_ROSTER + MEMBER_TRAINING) fetch
  // inside the cutoff window — those report types are excluded from the
  // post-cutoff cadence (they were captured by the T-1 anchor's full fetch).
  // The post-meeting (T+2) fetch lives in the "default" phase, which only
  // engages after the window has closed, so it is left untouched.
  if (phase === "t_minus_1") {
    if (!inCutoffWindow) {
      await createProfileFetchJobIfNeeded(schedule.chapterId, "pre-meeting");
    } else {
      logger.debug("Skipping pre-meeting profile fetch during cutoff window", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
      });
    }
  } else if (phase === "default") {
    // Check if we're 2 days after the most recent meeting
    const pastMeetings = meetings
      .filter((m) => m.date <= now)
      .sort((a, b) => b.date.getTime() - a.date.getTime());

    if (pastMeetings.length > 0) {
      const daysSinceMeeting = Math.floor(
        (now.getTime() - pastMeetings[0].date.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysSinceMeeting === 2) {
        await createProfileFetchJobIfNeeded(schedule.chapterId, "post-meeting");
      }
    }
  }

  // Always advance nextScheduledAt so the outer query does not re-fire this
  // schedule on every poll cycle. nextScheduledAt is the single scheduling
  // authority — no secondary shouldFetchNow guard needed.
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

/**
 * Create a profile data fetch job (CHAPTER_ROSTER + MEMBER_TRAINING)
 * Only if there's no pending/processing profile job already
 */
async function createProfileFetchJobIfNeeded(
  chapterId: string,
  trigger: string
): Promise<void> {
  // Check for existing pending/processing profile fetch job
  const existing = await prisma.bniFetchJob.findFirst({
    where: {
      chapterId,
      status: { in: ["PENDING", "PROCESSING"] },
      reportTypes: { hasSome: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] },
    },
  });

  if (existing) {
    logger.debug("Profile fetch job already pending, skipping", {
      chapterId,
      existingJobId: existing.id,
    });
    return;
  }

  await prisma.bniFetchJob.create({
    data: {
      chapterId,
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
      status: "PENDING",
      priority: 0,
      triggeredBy: "SYSTEM",
      triggerType: "SCHEDULED",
    },
  });

  logger.info("Profile data fetch job created", {
    chapterId,
    trigger,
    reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
  });
}
