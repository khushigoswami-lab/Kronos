import type { Prisma } from "@prisma/client";
import { matchRosterNames } from "./roster-matcher";

/** Removed identities are excluded even if inconsistent data marks them ACTIVE. */
export async function loadVisitorInviterMatcher(client: Pick<Prisma.TransactionClient, "member">, chapterId: string) {
  const members = await client.member.findMany({ where: { chapterId, removedByAdminAt: null },
    select: { id: true, firstName: true, lastName: true } });
  return { matchName(name: string) {
    return matchRosterNames(members, [{ fullName: name }]).matched[0]
      ?? { memberId: null, confidence: "no_match" as const };
  } };
}
