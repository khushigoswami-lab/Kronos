import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayEditSeating } from "@/lib/seating/seating-access";
import { prisma } from "@/lib/prisma";
import { randomize, type Assignment } from "@/lib/seating/randomize";
import { isSeatingMember } from "@/lib/seating/member-eligibility";
import { replaceDraftAssignments, SeatingError, validateDraftAssignments } from "@/lib/seating/draft-store";

type RouteParams = { params: Promise<{ chapterId: string; orderId: string }> };
const requestSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  preserveLocked: z.boolean().optional(),
});

/** Shuffle the complete active roster and configured layout, preserving explicit locks. */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, orderId } = await params;
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(await userMayEditSeating(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const order = await prisma.seatingOrder.findUnique({ where: { id: orderId }, include: { assignments: true } });
    if (!order) return NextResponse.json({ error: "Seating order not found" }, { status: 404 });
    if (order.chapterId !== chapterId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (order.status !== "DRAFT") {
      return NextResponse.json({ error: "Can only randomize a DRAFT seating order" }, { status: 400 });
    }

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new SeatingError(400, "Refresh seating before shuffling: a valid expectedUpdatedAt draft version is required.");
    }
    if (parsed.data.preserveLocked === false) {
      throw new SeatingError(400, "Shuffle preserves explicit locks. Unlock the intended seats in the editor before shuffling.");
    }

    const assignments: Assignment[] = order.assignments.map((assignment) => {
      const locked = assignment.assignmentType === "PERSON_LOCKED" || assignment.assignmentType === "ROLE_LOCKED";
      if (locked && !assignment.memberId) {
        throw new SeatingError(400, `Seat ${assignment.seatNumber} has an empty lock. Unlock or resolve it before shuffling.`);
      }
      return {
        seatNumber: assignment.seatNumber,
        assignmentType: !locked && !assignment.memberId ? "EMPTY" : assignment.assignmentType,
        memberId: assignment.memberId,
        roleDefinitionId: assignment.roleDefinitionId,
        isVisitorAnchor: locked ? assignment.isVisitorAnchor : false,
      };
    });

    // Resolve current chapter role holders before the pure engine; the guarded
    // replacement validates the resulting state again inside its write transaction.
    const validated = await prisma.$transaction((tx) => validateDraftAssignments(tx, chapterId, assignments));
    const [members, avoidancePairs, defaults] = await Promise.all([
      prisma.member.findMany({
        where: { chapterId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
      prisma.seatingAvoidancePair.findMany({ where: { chapterId }, select: { memberAId: true, memberBId: true } }),
      prisma.seatingLayoutDefaults.findUnique({ where: { chapterId } }),
    ]);

    const activeMemberIds = members.filter(isSeatingMember).map((member) => member.id);
    let result;
    try {
      result = randomize({
        assignments: validated,
        activeMembers: activeMemberIds,
        avoidancePairs,
        layout: defaults ?? undefined,
      });
    } catch (error) {
      if (error instanceof Error) throw new SeatingError(400, error.message);
      throw error;
    }

    const updated = await replaceDraftAssignments({
      chapterId, orderId, expectedUpdatedAt: parsed.data.expectedUpdatedAt,
      assignments: result.assignments,
      expectedActiveMemberIds: activeMemberIds,
    });
    return NextResponse.json({ data: updated });
  } catch (error) {
    if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error randomizing seating order:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
