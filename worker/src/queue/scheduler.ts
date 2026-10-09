import { prisma } from "../db/prisma";
import { logger } from "../utils/logger";
import cronParser from "cron-parser";
import { BniReportType, MeetingDay } from "@prisma/client";
import {
  getMeetingDaysInRange,
  getFrequencyForPhase,
  calculateNextFetchTimeAligned,
  meetingDayToNumber,
  type FrequencyConfig,
  type MeetingDay as MeetingDayType,
  type SchedulingPhase,
} from "../utils/meeting-schedule";
import { getRtLockCycle, isInRtLockWindow, nextRtLockCutoff } from "../utils/rt-lock-time";
import { applyRtLockToNewJob } from "./rt-lock";

/**
 * The chapter columns the scheduler needs besides the schedule itself.
 * Phase and the cutoff window are judged on the CHAPTER's timezone; the
 * schedule's own `timezone` is only used to evaluate its cron expressions.
 */
interface SchedulerChapter {
  timezone: string;
  meetingDay: MeetingDay;
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
}

const WEEKDAY_NUMBERS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Resolve the cadence phase from the chapter's local calendar day.  The
 * worker host can be UTC while a chapter has already crossed midnight; using
 * Date#getDay in that case incorrectly leaves a completed meeting in T-1.
 */
function getChapterLocalSchedulingPhase(
  now: Date,
  meetingDay: MeetingDayType,
  timezone: string,
): SchedulingPhase {
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    weekday: "short",
  }).format(now);
  const currentDay = WEEKDAY_NUMBERS[weekday];
  if (currentDay === undefined) {
    throw new Error(`Unable to resolve chapter-local weekday for timezone ${timezone}`);
  }

  const daysUntilMeeting = (meetingDayToNumber(meetingDay) - currentDay + 7) % 7;
  if (daysUntilMeeting <= 1) return "t_minus_1";
  if (daysUntilMeeting <= 2) return "t_minus_2";
  if (daysUntilMeeting <= 3) return "t_minus_3";
  return "default";
}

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
    // An explicit reconnect may enable a schedule before its validation job
    // finishes. Do not make provider work eligible until validation succeeds.
    if (!schedule.chapter.bniCredential?.isValidated) {
      logger.warn("Schedule skipped - credentials are missing or unvalidated", {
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

/** `nextRun`, or the chapter's next R&T cutoff if that comes first. */
function capAtNextCutoff(nextRun: Date, now: Date, chapter: SchedulerChapter): Date {
  const cutoff = nextRtLockCutoff(now, chapter);
  return cutoff.getTime() < nextRun.getTime() ? cutoff : nextRun;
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
    chapter: SchedulerChapter;
  },
  now: Date
): Promise<void> {
  const meetingDay = schedule.chapter.meetingDay as MeetingDayType;

  // Get meeting days for current and next month (for boundary handling)
  const meetings = getMeetingDaysInRange(now, meetingDay);

  // Determine current phase based on proximity to NEXT meeting
  // Phases: default (12h x2/day), t_minus_3 (6h), t_minus_2 (4h), t_minus_1 (2h)
  // Note: meeting day itself is t_minus_1 (daysUntilMeeting = 0 ≤ 1)
  const phase = getChapterLocalSchedulingPhase(now, meetingDay, schedule.chapter.timezone);

  // Get frequency for this phase (with optional custom config)
  const customConfig = schedule.frequencyConfig as Record<string, FrequencyConfig> | null;
  const frequency = getFrequencyForPhase(phase, customConfig);

  // Are we currently inside the chapter's R&T lock window? Window = [cutoff time on the
  // cutoff day, end of the meeting day] on the chapter's clock. The lock itself is an
  // RT_LOCK job created by ensureRtLockJobs() (rt-lock.ts) in both schedule modes.
  // Inside the window the regular cadence queues NOTHING: the lock job owns PALMS and Slips
  // Audit (it used to be a Slips Audit job about every two hours through the meeting day,
  // which re-imported slips after the lock), and Sponsor / Visitor / profile fetches wait for
  // the window to close.
  const rtCycle = getRtLockCycle(now, schedule.chapter);
  const inCutoffWindow = isInRtLockWindow(now, rtCycle);

  // Build report types list
  const reportTypes: BniReportType[] = [];
  if (inCutoffWindow) {
    const skipped: BniReportType[] = [];
    if (schedule.autoFetchPalms) skipped.push("PALMS");
    if (schedule.autoFetchSponsor) skipped.push("SPONSOR", "VISITOR");
    if (schedule.autoFetchSlipsAudit) skipped.push("SLIPS_AUDIT");
    if (skipped.length > 0) {
      logger.debug("Skipping scheduled reportTypes during the R&T lock window", {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        skippedReportTypes: skipped,
      });
    }
  } else {
    if (schedule.autoFetchPalms) reportTypes.push("PALMS");
    if (schedule.autoFetchSponsor) reportTypes.push("SPONSOR", "VISITOR");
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

    if (existingJob) {
      logger.debug("Skipping job creation — active job already covers report types", {
        scheduleId: schedule.id,
        existingJobId: existingJob.id,
        reportTypes,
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

  // Profile data reports: run on T-1 (meeting day + day before) and T+2 (2 days after)
  // Only create if not already pending/processing.
  //
  // R14: suppress the pre-meeting (CHAPTER_ROSTER + MEMBER_TRAINING) fetch
  // inside the cutoff window — those report types are excluded from the
  // post-cutoff cadence.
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
  // Never step over the cutoff: a tick must exist at (or before) it so the schedule is
  // re-evaluated on time, whatever the cadence or cron slot would otherwise say.
  const nextRun = capAtNextCutoff(calculateNextFetchTimeAligned(phase, frequency, now), now, schedule.chapter);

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
// DEPRECATED: every row now uses the ramp; this path is a fallback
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
    chapter: SchedulerChapter;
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
    // Which report types this schedule wants
    const wanted: BniReportType[] = [];
    if (schedule.autoFetchPalms) wanted.push("PALMS");
    if (schedule.autoFetchSponsor) wanted.push("SPONSOR", "VISITOR");
    if (schedule.autoFetchSlipsAudit) wanted.push("SLIPS_AUDIT");

    // R&T lock: once the lock for the upcoming meeting is effective, PALMS and Slips Audit are
    // left out until the meeting day ends (Kronos, Wed 06:00Z: [SPONSOR, VISITOR]). Throws if the
    // lookup fails, in which case nothing is created and the schedule stays due for the next try.
    const guarded = await applyRtLockToNewJob({ id: schedule.chapterId, ...schedule.chapter }, wanted, now);
    const reportTypes = guarded.reportTypes;

    if (guarded.dropped.length > 0) {
      const context = {
        scheduleId: schedule.id,
        chapterId: schedule.chapterId,
        meetingDate: guarded.meetingDate,
        lockJobId: guarded.lockJobId,
        dropped: guarded.dropped,
        remaining: reportTypes,
      };
      if (reportTypes.length > 0) logger.info("R&T locked: left report types out of new job", context);
      else logger.info("R&T locked: no report types left for new job, not created", context);
    }

    if (reportTypes.length > 0) {
      await prisma.bniFetchJob.create({
        data: {
          chapterId: schedule.chapterId,
          reportTypes,
          status: "PENDING",
          priority: 0,
          triggeredBy: "SYSTEM",
          triggerType: "SCHEDULED",
          ...(guarded.resultData ? { resultData: guarded.resultData } : {}),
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

  // Calculate next run time, never past the next cutoff (the cron slot after 7 Oct would
  // otherwise be 1 Nov, and no tick would exist at the cutoff).
  const nextRun = capAtNextCutoff(interval.next().toDate(), now, schedule.chapter);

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
