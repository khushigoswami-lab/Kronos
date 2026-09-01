import { prisma } from "@/lib/prisma";

export const MAX_SEAT_GRACE_COUNT = 3;

export interface SeatLimitStatus {
  chapterId: string;
  chapterName: string;
  seatCeiling: number | null;
  activeMemberCount: number;
  graceLimit: number | null;
  seatLimitExceeded: boolean;
  excessMembers: number;
}

/**
 * Universal calculation for chapter seat limits:
 * - If seatCeiling is null (e.g. grandfathered / unlimited): never exceeded.
 * - Otherwise:
 *     graceLimit = seatCeiling + 3
 *     seatLimitExceeded = activeMemberCount > graceLimit
 *     (e.g., 34 active members on a 30-seat band exceeds limit and triggers payment gate).
 */
export async function checkChapterSeatLimit(chapterId: string): Promise<SeatLimitStatus> {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, name: true, seatCeiling: true },
  });

  if (!chapter) {
    return {
      chapterId,
      chapterName: "Unknown Chapter",
      seatCeiling: null,
      activeMemberCount: 0,
      graceLimit: null,
      seatLimitExceeded: false,
      excessMembers: 0,
    };
  }

  const activeMemberCount = await prisma.member.count({
    where: {
      chapterId,
      status: "ACTIVE",
    },
  });

  if (chapter.seatCeiling === null) {
    return {
      chapterId: chapter.id,
      chapterName: chapter.name,
      seatCeiling: null,
      activeMemberCount,
      graceLimit: null,
      seatLimitExceeded: false,
      excessMembers: 0,
    };
  }

  const graceLimit = chapter.seatCeiling + MAX_SEAT_GRACE_COUNT;
  const seatLimitExceeded = activeMemberCount > graceLimit;
  const excessMembers = Math.max(0, activeMemberCount - chapter.seatCeiling);

  return {
    chapterId: chapter.id,
    chapterName: chapter.name,
    seatCeiling: chapter.seatCeiling,
    activeMemberCount,
    graceLimit,
    seatLimitExceeded,
    excessMembers,
  };
}
