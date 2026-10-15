/**
 * Roster synchronization logic and safety guards.
 */
import type { MemberStatus, Prisma } from "@prisma/client";

/**
 * Decides whether to skip member deactivation during a roster sync.
 *
 * GUARD (G50): If the report matches fewer than 50% of the current active
 * members in a chapter with more than 5 active members, the report is likely
 * incomplete, empty, or corrupt (e.g., BNI Connect returned "No Matching Records Found").
 * In this case, skip deactivating unmatched members to prevent mass data loss.
 *
 * Both counts exclude waitingForBni, even waiting members linked by this run:
 * callers count from the pre-import snapshot. 4/10 skips; 5/10 allows normal
 * deactivation, regardless of how many waiting members the report includes.
 * An unresolved identity overrides G50 and protects the entire run's roster.
 *
 * @param currentActiveCount Number of established active members in the chapter
 * @param matchedActiveCount Number of established active members matched in the report
 * @returns true if deactivation should be skipped, false if deactivation may proceed
 */
export function shouldSkipDeactivation(
  currentActiveCount: number,
  matchedActiveCount: number
): boolean {
  return currentActiveCount > 5 && matchedActiveCount < currentActiveCount * 0.5;
}

/** Shared PALMS/slips roster transition. The caller retains the existing G50 counts. */
export async function syncRosterMember(
  client: Pick<Prisma.TransactionClient, "member">,
  member: {
    id: string;
    status: MemberStatus;
    waitingForBni: boolean;
    removedByAdminAt: Date | null;
  },
  options: {
    chapterId: string;
    isMatched: boolean;
    skipDeactivation: boolean;
    log?: (message: string) => void;
  },
): Promise<"activated" | "deactivated" | "updated" | "unchanged" | "skipped-admin"> {
  const log = options.log ?? console.log;
  if (member.removedByAdminAt) {
    if (options.isMatched) {
      log(`[ROSTER] Skipped admin-removed member ${member.id} in chapter ${options.chapterId}`);
    }
    return "skipped-admin";
  }

  const data: { status?: MemberStatus; waitingForBni?: boolean } = {};
  let result: "activated" | "deactivated" | "updated" = "updated";
  if (options.isMatched) {
    if (member.status !== "ACTIVE") { data.status = "ACTIVE"; result = "activated"; }
    if (member.waitingForBni) data.waitingForBni = false;
  } else if (!options.skipDeactivation && member.status === "ACTIVE" && !member.waitingForBni) {
    data.status = "INACTIVE";
    result = "deactivated";
  }
  if (Object.keys(data).length === 0) return "unchanged";

  // Recheck the override in the write itself: an import may have read its roster
  // before the admin removal committed. Never undo that later removal.
  const updated = await client.member.updateMany({
    where: { id: member.id, chapterId: options.chapterId, removedByAdminAt: null },
    data,
  });
  if (updated.count > 0) return result;
  if (options.isMatched) {
    const current = await client.member.findFirst({
      where: { id: member.id, chapterId: options.chapterId },
      select: { removedByAdminAt: true },
    });
    if (current?.removedByAdminAt) {
      log(`[ROSTER] Skipped admin-removed member ${member.id} in chapter ${options.chapterId}`);
      return "skipped-admin";
    }
  }
  return "unchanged";
}
