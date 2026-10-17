import { prisma } from "@/lib/prisma";
import type { MemberStatus } from "@prisma/client";

export const ARCHIVE_THRESHOLD_DAYS = 30;

export function getThirtyDaysAgo(now: Date = new Date()): Date {
  return new Date(now.getTime() - ARCHIVE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);
}

export type MemberArchivalCheckInput = {
  status?: MemberStatus | string | null;
  droppedAt?: Date | null;
  isArchived?: boolean | null;
  waitingForBni?: boolean | null;
};

/**
 * Determines whether a member is considered archived according to S7.1 rules:
 * - Waiting members (waitingForBni === true) are NEVER archived (SC3).
 * - Explicitly marked isArchived === true are archived (SC2).
 * - Inactive members dropped more than 30 days ago are archived (SC2).
 * - Inactive members dropped within 30 days are "Recently removed", NOT archived (SC1).
 */
export function isMemberArchived(
  member: MemberArchivalCheckInput,
  now: Date = new Date()
): boolean {
  if (member.waitingForBni === true) {
    return false;
  }

  if (member.isArchived === true) {
    return true;
  }

  if (member.status === "INACTIVE" && member.droppedAt) {
    const droppedTime = new Date(member.droppedAt).getTime();
    const thresholdTime = getThirtyDaysAgo(now).getTime();
    return droppedTime <= thresholdTime;
  }

  return false;
}

/**
 * Derives whether an inactive member qualifies as "Recently removed" (within 30 days).
 */
export function isRecentlyRemoved(
  member: MemberArchivalCheckInput,
  now: Date = new Date()
): boolean {
  if (member.status !== "INACTIVE") return false;
  if (!member.droppedAt) return false;
  const droppedTime = new Date(member.droppedAt).getTime();
  const thresholdTime = getThirtyDaysAgo(now).getTime();
  return droppedTime > thresholdTime;
}

/**
 * Batch archives all inactive members who have been dropped for >= 30 days,
 * preserving all history (attendance, scoring, connections, etc.) without hard deleting.
 * Guarantees waiting members are never archived.
 */
export async function archiveStaleInactiveMembers(params?: {
  chapterId?: string;
  now?: Date;
}): Promise<{ count: number }> {
  const now = params?.now ?? new Date();
  const thirtyDaysAgo = getThirtyDaysAgo(now);

  const where: Record<string, unknown> = {
    status: "INACTIVE",
    isArchived: false,
    waitingForBni: false,
    droppedAt: {
      lte: thirtyDaysAgo,
    },
  };

  if (params?.chapterId) {
    where.chapterId = params.chapterId;
  }

  const result = await prisma.member.updateMany({
    where,
    data: {
      isArchived: true,
      archivedAt: now,
    },
  });

  return { count: result.count };
}

/**
 * Restores an archived member back to unarchived state.
 */
export async function restoreArchivedMember(memberId: string) {
  return prisma.member.update({
    where: { id: memberId },
    data: {
      isArchived: false,
      archivedAt: null,
    },
  });
}
