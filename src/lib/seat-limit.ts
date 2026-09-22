import { prisma } from "@/lib/prisma";

export const MAX_SEAT_GRACE_COUNT = 3;
/** @deprecated Lockout is immediate once past grace; kept for callers/tests that still reference it. */
export const SEAT_WARNING_DAYS = 7;

/**
 * Local-dev only. Requires BYPASS_SEAT_LIMIT=true AND non-production NODE_ENV.
 * Staging/prod never honor this even if the env var is accidentally set.
 */
export function isSeatLimitBypassEnabled(): boolean {
  if (process.env.BYPASS_SEAT_LIMIT !== "true") return false;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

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
 * Chapter seat limits:
 * - If seatCeiling is null (grandfathered / unlimited): never warned, never exceeded.
 * - If activeMemberCount <= seatCeiling:
 *     Within purchased capacity. No warning, no lockout. Clears any prior overflow timestamp.
 * - If seatCeiling < activeMemberCount <= graceLimit (seatCeiling + 3):
 *     Soft overflow: `seatWarningActive = true` (banner + upgrade CTA), no hard lockout.
 * - If activeMemberCount > graceLimit:
 *     Hard lockout immediately: `seatLimitExceeded = true` → middleware sends chapter users
 *     to `/account/seat-limit` (payment gate).
 */
export async function checkChapterSeatLimit(chapterId: string): Promise<SeatLimitStatus> {
  if (isSeatLimitBypassEnabled()) {
    return {
      chapterId,
      chapterName: "Local bypass",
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
  const isOverCeiling = activeMemberCount > chapter.seatCeiling;
  const isOverGrace = activeMemberCount > graceLimit;
  const excessMembers = Math.max(0, activeMemberCount - chapter.seatCeiling);

  if (!isOverCeiling) {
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

  // Soft overflow: over purchased band but still within +3 grace — prompt to pay, no lockout
  if (!isOverGrace) {
    if (chapter.seatOverflowWarningStartedAt) {
      try {
        await prisma.chapter.update({
          where: { id: chapter.id },
          data: { seatOverflowWarningStartedAt: null },
        });
      } catch {
        // Safe to ignore
      }
    }

    return {
      chapterId: chapter.id,
      chapterName: chapter.name,
      seatCeiling: chapter.seatCeiling,
      activeMemberCount,
      graceLimit,
      seatWarningActive: true,
      seatLimitExceeded: false,
      daysRemaining: null,
      warningStartedAt: null,
      excessMembers,
    };
  }

  // Past grace (+3) — immediate payment lockout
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

  return {
    chapterId: chapter.id,
    chapterName: chapter.name,
    seatCeiling: chapter.seatCeiling,
    activeMemberCount,
    graceLimit,
    seatWarningActive: false,
    seatLimitExceeded: true,
    daysRemaining: 0,
    warningStartedAt,
    excessMembers,
  };
}
