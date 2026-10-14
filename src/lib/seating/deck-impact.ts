import { hasMemberSeats, isIncludedSeatingMember, loadLegacySeatingSelection } from "@/lib/ppt/seating-members";
import { prisma } from "@/lib/prisma";

type ImpactOrder = {
  id: string;
  assignments: {
    seatNumber: number;
    memberId: string | null;
    assignmentType: string;
    roleDefinitionId: string | null;
    member: { id: string; status: string; removedByAdminAt?: Date | null } | null;
  }[];
};

export type SeatingDeckImpact = {
  source: "PUBLISHED" | "DRAFT" | "LEGACY" | "ACTIVE_MEMBERS";
  orderId: string | null;
  droppedSeats: { seatNumber: number; memberId: string }[];
  unseatedActiveMemberIds: string[];
  draftDiffersFromPublished: boolean;
  /** When true, the legacy source selects zero cards; seat identity counts are unknown. */
  legacySourceUnresolved?: boolean;
};

function signature(order: ImpactOrder): string {
  return JSON.stringify(order.assignments.filter(a => a.memberId !== null)
    .map(a => [a.seatNumber, a.memberId, a.assignmentType, a.roleDefinitionId])
    .sort((a, b) => Number(a[0]) - Number(b[0])));
}

/** Informational only: this adds no deck/job warning and never writes data. */
export async function loadSeatingDeckImpact(chapterId: string, draft: ImpactOrder | null, published: ImpactOrder | null): Promise<SeatingDeckImpact> {
  const active = await prisma.member.findMany({ where: { chapterId, status: "ACTIVE" }, select: { id: true } });
  const activeIds = new Set(active.map(m => m.id));
  const order = published && hasMemberSeats(published) ? published : draft && hasMemberSeats(draft) ? draft : null;
  const included = new Set<string>();
  const droppedSeats: SeatingDeckImpact["droppedSeats"] = [];
  let legacySourceUnresolved = false;
  let source: SeatingDeckImpact["source"] = order === published && order ? "PUBLISHED" : "DRAFT";
  if (order) {
    for (const a of order.assignments) {
      if (!a.memberId || a.member?.removedByAdminAt) continue;
      if (!a.member || !isIncludedSeatingMember(a.member, activeIds)) droppedSeats.push({ seatNumber: a.seatNumber, memberId: a.memberId });
      else included.add(a.memberId);
    }
  } else {
    const legacy = await loadLegacySeatingSelection(chapterId);
    source = legacy !== null ? "LEGACY" : "ACTIVE_MEMBERS";
    legacySourceUnresolved = legacy?.unresolved ?? false;
    for (const member of legacy?.members ?? []) if (member.id && isIncludedSeatingMember(member, activeIds)) included.add(member.id);
  }
  return {
    source, orderId: order?.id ?? null, droppedSeats,
    // An unresolved name source cannot prove which ACTIVE identities have seats.
    unseatedActiveMemberIds: legacySourceUnresolved ? [] : active.filter(m => !included.has(m.id)).map(m => m.id).sort(),
    draftDiffersFromPublished: source === "PUBLISHED" && Boolean(draft && published && signature(draft) !== signature(published)),
    legacySourceUnresolved,
  };
}
