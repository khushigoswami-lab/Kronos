import type { Prisma } from "@prisma/client";

type TxClient = Prisma.TransactionClient;

// Captures the MemberProfile state for `memberId` BEFORE an approval mutates
// it, writing one append-only ProfileSnapshot row. Caller supplies the
// transaction client so the snapshot is atomic with the approval update.
//
// Returns the snapshot row created, or null if the member has no profile yet
// (in which case there's nothing to snapshot — the approval is creating the
// first MemberProfile state).
export async function snapshotMemberProfile(
  tx: TxClient,
  args: {
    memberId: string;
    submissionId?: string | null;
    triggeredBy?: string | null;
    source: "pre_approval" | "admin_edit" | "manual_export";
  },
) {
  const profile = await tx.memberProfile.findUnique({
    where: { memberId: args.memberId },
  });
  if (!profile) return null;

  const member = await tx.member.findUnique({
    where: { id: args.memberId },
    select: { chapterId: true },
  });
  if (!member) return null;

  return tx.profileSnapshot.create({
    data: {
      memberId: args.memberId,
      chapterId: member.chapterId,
      snapshotJson: profile as unknown as Prisma.InputJsonValue,
      source: args.source,
      triggeredBy: args.triggeredBy ?? null,
      submissionId: args.submissionId ?? null,
    },
  });
}
