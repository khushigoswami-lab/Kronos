import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { seatAssignmentSchema, type SeatAssignmentInput } from "@/lib/validations/seating";
import { buildColumnOrder } from "./seat-layout";
import { isSeatingMember } from "./member-eligibility";
import { mapSeatingOrder, resolvedOrderInclude } from "./api-contract";

export class SeatingError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export type DraftVersion = { chapterId: string; orderId: string; expectedUpdatedAt: string };

/** All draft/geometry writes share this lock so layouts cannot hide concurrent edits. */
export async function lockSeatingChapter(tx: Prisma.TransactionClient, chapterId: string): Promise<void> {
  const chapter = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT id FROM "Chapter" WHERE id = ${chapterId} FOR UPDATE`);
  if (!chapter.length) throw new SeatingError(404, "Chapter not found.");
}

/** Compare-and-set acquires the row lock before assignments can be replaced. */
export async function claimDraftVersion(tx: Prisma.TransactionClient, version: DraftVersion): Promise<Date> {
  const previous = new Date(version.expectedUpdatedAt);
  if (!version.expectedUpdatedAt || !Number.isFinite(previous.getTime())) {
    throw new SeatingError(400, "Refresh seating before saving: the draft version is missing or invalid.");
  }
  await lockSeatingChapter(tx, version.chapterId);
  const updatedAt = new Date(Math.max(Date.now(), previous.getTime() + 1));
  const claimed = await tx.seatingOrder.updateMany({
    where: { id: version.orderId, chapterId: version.chapterId, status: "DRAFT", updatedAt: previous },
    data: { updatedAt },
  });
  if (claimed.count !== 1) {
    throw new SeatingError(409, "Seating changed since it was loaded. Refresh and retry your edit.");
  }
  return updatedAt;
}

/** Validate chapter identity and resolve role holders inside the write transaction. */
export async function validateDraftAssignments(
  tx: Prisma.TransactionClient, chapterId: string, input: SeatAssignmentInput[],
  retained: SeatAssignmentInput[] = [],
): Promise<SeatAssignmentInput[]> {
  const parsed = input.map((assignment) => {
    const result = seatAssignmentSchema.safeParse(assignment);
    if (!result.success) throw new SeatingError(400, `Seat ${assignment.seatNumber}: ${result.error.issues[0].message}`);
    return result.data;
  });
  const defaults = await tx.seatingLayoutDefaults.findUnique({ where: { chapterId } });
  const layout = defaults ?? { ltSeats: 3, innerPerSide: 26, middlePerSide: 0, outerPerSide: 27 };
  const validSeats = new Set(Object.values(buildColumnOrder(layout)).flat());
  const seenSeats = new Set<number>();
  for (const assignment of parsed) {
    if (!validSeats.has(assignment.seatNumber)) throw new SeatingError(400, `Seat ${assignment.seatNumber} is outside the configured layout.`);
    if (seenSeats.has(assignment.seatNumber)) throw new SeatingError(400, `Seat ${assignment.seatNumber} appears more than once.`);
    seenSeats.add(assignment.seatNumber);
  }

  const requestedIds = [...new Set(parsed.flatMap((a) => a.memberId ? [a.memberId] : []))];
  const members = requestedIds.length ? await tx.member.findMany({
    where: { chapterId, id: { in: requestedIds } },
    select: { id: true, firstName: true, lastName: true, email: true, status: true },
  }) : [];
  const membersById = new Map(members.map(m => [m.id, m]));
  const unchangedInactive = (a: SeatAssignmentInput): boolean => {
    const member = a.memberId ? membersById.get(a.memberId) : undefined;
    return Boolean(member && member.status !== "ACTIVE" && isSeatingMember(member) && retained.some(previous =>
      previous.seatNumber === a.seatNumber && previous.memberId === a.memberId
      && previous.assignmentType === a.assignmentType && previous.roleDefinitionId === a.roleDefinitionId));
  };

  const roleIds = [...new Set(parsed.flatMap((a) => a.roleDefinitionId ? [a.roleDefinitionId] : []))];
  const roles = roleIds.length ? await tx.roleDefinition.findMany({
    where: { chapterId, id: { in: roleIds }, isActive: true },
    select: { id: true, name: true, allowMultiple: true },
  }) : [];
  const designations = roleIds.length ? await tx.chapterDesignation.findMany({
    where: { chapterId, roleDefinitionId: { in: roleIds }, member: { chapterId, status: "ACTIVE" } },
    include: { member: { select: { id: true, firstName: true, lastName: true, email: true } } },
  }) : [];
  const seenRoles = new Set<string>();
  const resolved = parsed.map((assignment) => {
    if (unchangedInactive(assignment)) {
      if (assignment.roleDefinitionId) {
        const role = roles.find(r => r.id === assignment.roleDefinitionId);
        if (role && !role.allowMultiple && seenRoles.has(role.id)) throw new SeatingError(400, `${role.name} can be locked to only one seat.`);
        seenRoles.add(assignment.roleDefinitionId);
      }
      return assignment;
    }
    if (assignment.assignmentType !== "ROLE_LOCKED") return assignment;
    const role = roles.find((r) => r.id === assignment.roleDefinitionId);
    if (!role) throw new SeatingError(400, `Seat ${assignment.seatNumber}: this role is unavailable in the chapter.`);
    if (!role.allowMultiple && seenRoles.has(role.id)) throw new SeatingError(400, `${role.name} can be locked to only one seat.`);
    seenRoles.add(role.id);
    const holders = [...new Map(designations
      .filter((d) => d.roleDefinitionId === role.id && isSeatingMember(d.member))
      .map((d) => [d.memberId, d.member])).keys()];
    if (!holders.length) throw new SeatingError(400, `${role.name} has no active member assigned. Choose a role holder first.`);
    if (!role.allowMultiple && holders.length !== 1) throw new SeatingError(400, `${role.name} has multiple holders. Resolve the role before locking it.`);
    if (assignment.memberId && !holders.includes(assignment.memberId)) {
      throw new SeatingError(400, `Seat ${assignment.seatNumber}: the selected member is not a current ${role.name} holder.`);
    }
    if (!assignment.memberId && holders.length !== 1) throw new SeatingError(400, `Choose which ${role.name} member to lock to this seat.`);
    return { ...assignment, memberId: assignment.memberId ?? holders[0] };
  });

  const memberIds = resolved.flatMap((a) => a.memberId ? [a.memberId] : []);
  if (new Set(memberIds).size !== memberIds.length) throw new SeatingError(400, "A member can occupy only one seat. Move or swap their existing assignment.");
  // Auto-resolved role holders may not have been explicitly requested.
  const autoResolvedIds = memberIds.filter(id => !membersById.has(id));
  if (autoResolvedIds.length) {
    const autoResolved = await tx.member.findMany({
      where: { chapterId, status: "ACTIVE", id: { in: autoResolvedIds } },
      select: { id: true, firstName: true, lastName: true, email: true, status: true },
    });
    for (const member of autoResolved) membersById.set(member.id, member);
  }
  for (const a of resolved) {
    if (!a.memberId) continue;
    const member = membersById.get(a.memberId);
    if (!member || !isSeatingMember(member) || (member.status !== "ACTIVE" && !unchangedInactive(a))) {
      throw new SeatingError(400, "A selected member is missing, inactive, a legacy import placeholder, or belongs to another chapter. Refresh the member list.");
    }
  }
  // Vacant physical positions are generated by the chart, not persisted as assignments.
  return resolved.filter((a) => a.memberId !== null).sort((a, b) => a.seatNumber - b.seatNumber);
}

type ReplaceInput = DraftVersion & { assignments: SeatAssignmentInput[]; monthLabel?: string | null; expectedActiveMemberIds?: string[]; sourcePublishedOrderId?: string };

/** Only persisted, chapter-scoped before-images can authorize inactive retention. */
async function readRetentionOrder(tx: Prisma.TransactionClient, chapterId: string, orderId: string, status: "DRAFT" | "PUBLISHED") {
  const order = await tx.seatingOrder.findUnique({
    where: { id: orderId, chapterId, status }, include: { assignments: true },
  });
  if (!order) throw new SeatingError(404, "Source seating order not found. Refresh seating.");
  return {
    ...order,
    assignments: order.assignments
      .filter(a => a.memberId !== null || a.assignmentType === "ROLE_LOCKED")
      .map(a => ({ seatNumber: a.seatNumber, assignmentType: a.assignmentType, memberId: a.memberId,
        roleDefinitionId: a.assignmentType === "ROLE_LOCKED" ? a.roleDefinitionId : null, isVisitorAnchor: false })),
  };
}

export async function replaceDraftAssignments(input: ReplaceInput) {
  return prisma.$transaction(async (tx) => {
    const updatedAt = await claimDraftVersion(tx, input);
    if (input.expectedActiveMemberIds) {
      const roster = await tx.member.findMany({
        where: { chapterId: input.chapterId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      const actual = new Set(roster.filter(isSeatingMember).map((member) => member.id));
      const expected = new Set(input.expectedActiveMemberIds);
      if (actual.size !== expected.size || [...expected].some((id) => !actual.has(id))) {
        throw new SeatingError(409, "The active member roster changed during shuffle. Refresh and shuffle again so every active member is included.");
      }
    }
    const previous = await readRetentionOrder(tx, input.chapterId, input.sourcePublishedOrderId ?? input.orderId, input.sourcePublishedOrderId ? "PUBLISHED" : "DRAFT");
    let requested = input.sourcePublishedOrderId ? previous.assignments : input.assignments;
    if (!input.sourcePublishedOrderId) {
      // The API masks admin-removed identities. An unrelated full-order save
      // must not silently erase those stored before-images. An explicit new
      // occupant or different role at the same seat still replaces them.
      const hiddenCandidates = previous.assignments.filter(prior => {
        const next = requested.find(a => a.seatNumber === prior.seatNumber);
        return prior.memberId && (!next || (!next.memberId
          && next.assignmentType === prior.assignmentType && next.roleDefinitionId === prior.roleDefinitionId));
      });
      if (hiddenCandidates.length) {
        const removed = await tx.member.findMany({
          where: { chapterId: input.chapterId, id: { in: hiddenCandidates.map(a => a.memberId!) }, removedByAdminAt: { not: null } },
          select: { id: true, removedByAdminAt: true },
        });
        const removedIds = new Set(removed.filter(m => m.removedByAdminAt).map(m => m.id));
        const retained = hiddenCandidates.filter(a => removedIds.has(a.memberId!));
        const retainedSeats = new Set(retained.map(a => a.seatNumber));
        requested = [...requested.filter(a => !retainedSeats.has(a.seatNumber)), ...retained];
      }
    }
    const assignments = await validateDraftAssignments(tx, input.chapterId,
      requested, previous.assignments);
    await tx.seatingAssignment.deleteMany({ where: { orderId: input.orderId } });
    const order = await tx.seatingOrder.update({
      where: { id: input.orderId },
      data: {
        updatedAt,
        ...(input.sourcePublishedOrderId ? { monthLabel: previous.monthLabel } : input.monthLabel !== undefined ? { monthLabel: input.monthLabel } : {}),
        assignments: { create: assignments },
      },
      include: resolvedOrderInclude,
    });
    return mapSeatingOrder(order);
  });
}

export async function createDraftAssignments(input: {
  chapterId: string; assignments: SeatAssignmentInput[]; monthLabel?: string | null; sourcePublishedOrderId?: string;
}) {
  return prisma.$transaction(async (tx) => {
    // Chapter lock serializes draft creation without requiring a schema migration.
    await lockSeatingChapter(tx, input.chapterId);
    const existing = await tx.seatingOrder.findFirst({ where: { chapterId: input.chapterId, status: "DRAFT" }, select: { id: true } });
    if (existing) throw new SeatingError(409, "A seating draft already exists. Refresh before importing or creating another draft.");
    const source = input.sourcePublishedOrderId ? await readRetentionOrder(tx, input.chapterId, input.sourcePublishedOrderId, "PUBLISHED") : null;
    const assignments = await validateDraftAssignments(tx, input.chapterId, source?.assignments ?? input.assignments, source?.assignments ?? []);
    return mapSeatingOrder(await tx.seatingOrder.create({
      data: { chapterId: input.chapterId, status: "DRAFT", monthLabel: source?.monthLabel ?? input.monthLabel ?? null, assignments: { create: assignments } },
      include: resolvedOrderInclude,
    }));
  });
}
