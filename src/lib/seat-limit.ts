import { prisma } from "@/lib/prisma";

export const MAX_SEAT_GRACE_COUNT = 3;
export const SEAT_WARNING_DAYS = 7;

export interface SeatLimitStatus {
  chapterId: string;
  chapterName: string;
  seatCeiling: number | null;
  activeMemberCount: number;
  graceLimit: number | null;
  seatWarningActive: boolean;
  seatLimitExceeded: boolean;
  daysRemaining: number | null;
  warningStartedAt: Date | null;
  excessMembers: number;
}

/**
 * Universal calculation for chapter seat limits with a 7-day warning period:
 * - If seatCeiling is null (e.g. grandfathered / unlimited): never warned, never exceeded.
 * - If activeMemberCount <= graceLimit (seatCeiling + 3):
 *     Within capacity + grace. No warning, no lockout.
 * - If activeMemberCount > graceLimit (e.g., 34 active members on a 30-seat band):
 *     1. If no warning was previously started, timestamp `seatOverflowWarningStartedAt = new Date()`.
 *     2. During the 7 days: `seatWarningActive = true`, `seatLimitExceeded = false`, `daysRemaining = 7..1`.
 *     3. After 7 days elapsed: `seatWarningActive = false`, `seatLimitExceeded = true`, `daysRemaining = 0`.
 */
export async function checkChapterSeatLimit(chapterId: string): Promise<SeatLimitStatus> {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      name: true,
      seatCeiling: true,
      seatOverflowWarningStartedAt: true,
    },
  });

  if (!chapter) {
    return {
      chapterId,
      chapterName: "Unknown Chapter",
      seatCeiling: null,
      activeMemberCount: 0,
      graceLimit: null,
      seatWarningActive: false,
      seatLimitExceeded: false,
      daysRemaining: null,
      warningStartedAt: null,
      excessMembers: 0,
    };
  }

  const activeMemberCount = prisma.member?.count
    ? await prisma.member.count({
        where: {
          chapterId,
          status: "ACTIVE",
        },
      })
    : 0;

  if (chapter.seatCeiling === null) {
    return {
      chapterId: chapter.id,
      chapterName: chapter.name,
      seatCeiling: null,
      activeMemberCount,
      graceLimit: null,
      seatWarningActive: false,
      seatLimitExceeded: false,
      daysRemaining: null,
      warningStartedAt: null,
      excessMembers: 0,
    };
  }

  const graceLimit = chapter.seatCeiling + MAX_SEAT_GRACE_COUNT;
  const isOverGrace = activeMemberCount > graceLimit;
  const excessMembers = Math.max(0, activeMemberCount - chapter.seatCeiling);

  if (!isOverGrace) {
    // If active members dropped back within limit + grace, reset warning timestamp if present
    if (chapter.seatOverflowWarningStartedAt) {
      try {
        await prisma.chapter.update({
          where: { id: chapter.id },
          data: { seatOverflowWarningStartedAt: null },
        });
      } catch {
        // Safe to ignore update errors during read evaluations
      }
    }

    return {
      chapterId: chapter.id,
      chapterName: chapter.name,
      seatCeiling: chapter.seatCeiling,
      activeMemberCount,
      graceLimit,
      seatWarningActive: false,
      seatLimitExceeded: false,
      daysRemaining: null,
      warningStartedAt: null,
      excessMembers,
    };
  }

  // Active count exceeds grace limit (e.g. 34 members on a 30-member plan)
  let warningStartedAt = chapter.seatOverflowWarningStartedAt;
  if (!warningStartedAt) {
    warningStartedAt = new Date();
    try {
      await prisma.chapter.update({
        where: { id: chapter.id },
        data: { seatOverflowWarningStartedAt: warningStartedAt },
      });
    } catch {
      // Ignore concurrent race update errors
    }
  }

  const warningDurationMs = SEAT_WARNING_DAYS * 24 * 60 * 60 * 1000;
  const lockoutTime = new Date(warningStartedAt).getTime() + warningDurationMs;
  const now = Date.now();

  const isLockedOut = now > lockoutTime;
  const daysRemaining = isLockedOut
    ? 0
    : Math.max(1, Math.ceil((lockoutTime - now) / (24 * 60 * 60 * 1000)));

  return {
    chapterId: chapter.id,
    chapterName: chapter.name,
    seatCeiling: chapter.seatCeiling,
    activeMemberCount,
    graceLimit,
    seatWarningActive: !isLockedOut,
    seatLimitExceeded: isLockedOut,
    daysRemaining,
    warningStartedAt,
    excessMembers,
  };
}
