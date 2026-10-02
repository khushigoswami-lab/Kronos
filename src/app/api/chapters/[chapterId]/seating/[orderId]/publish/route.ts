import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { userMayEditSeating } from "@/lib/seating/seating-access";
import { prisma } from "@/lib/prisma";
import { mapSeatingOrder, resolvedOrderInclude } from "@/lib/seating/api-contract";
import { claimDraftVersion, SeatingError, validateDraftAssignments } from "@/lib/seating/draft-store";

type RouteParams = { params: Promise<{ chapterId: string; orderId: string }> };
const requestSchema = z.object({ expectedUpdatedAt: z.string().datetime() });

/** Publish only a nonempty, fully validated, version-claimed member draft. */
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

    const order = await prisma.seatingOrder.findUnique({ where: { id: orderId } });
    if (!order || order.chapterId !== chapterId) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (order.status !== "DRAFT") {
      return NextResponse.json({ error: "Only DRAFT orders can be published" }, { status: 400 });
    }

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new SeatingError(400, "Refresh seating before publishing: a valid expectedUpdatedAt draft version is required.");
    }

    const published = await prisma.$transaction(async (tx) => {
      const updatedAt = await claimDraftVersion(tx, { chapterId, orderId, expectedUpdatedAt: parsed.data.expectedUpdatedAt });
      const current = await tx.seatingOrder.findUnique({ where: { id: orderId }, include: { assignments: true } });
      if (!current || current.chapterId !== chapterId || current.status !== "DRAFT") {
        throw new SeatingError(409, "Seating changed since it was loaded. Refresh before publishing.");
      }
      const proposed = current.assignments.map((assignment) => {
        if ((assignment.assignmentType === "PERSON_LOCKED" || assignment.assignmentType === "ROLE_LOCKED") && !assignment.memberId) {
          throw new SeatingError(400, `Seat ${assignment.seatNumber} has an empty lock. Unlock or resolve it before publishing.`);
        }
        return {
          seatNumber: assignment.seatNumber,
          assignmentType: assignment.assignmentType,
          memberId: assignment.memberId,
          roleDefinitionId: assignment.roleDefinitionId,
          isVisitorAnchor: assignment.isVisitorAnchor,
        };
      });
      const assignments = await validateDraftAssignments(tx, chapterId, proposed);
      if (assignments.length === 0) throw new SeatingError(400, "Seat at least one active chapter member before publishing.");

      // Persist the validated member set so legacy empty rows cannot enter a published order.
      await tx.seatingAssignment.deleteMany({ where: { orderId } });
      return tx.seatingOrder.update({
        where: { id: orderId },
        data: { status: "PUBLISHED", publishedAt: new Date(), publishedBy: session.user.id, updatedAt, assignments: { create: assignments } },
        include: resolvedOrderInclude,
      });
    });

    return NextResponse.json({ data: mapSeatingOrder(published) });
  } catch (error) {
    if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error publishing seating order:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
