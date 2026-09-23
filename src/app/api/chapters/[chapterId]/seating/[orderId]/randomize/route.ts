import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { randomize } from "@/lib/seating/randomize";
import type { Assignment } from "@/lib/seating/randomize";

type RouteParams = {
  params: Promise<{ chapterId: string; orderId: string }>;
};

/**
 * POST /api/chapters/:chapterId/seating/:orderId/randomize
 *
 * Shuffles all FREE (non-locked, non-visitor-anchor) seat assignments for a
 * DRAFT seating order, respecting avoidance-pair constraints.
 *
 * Body: { preserveLocked?: boolean }  — default: true (locked seats untouched)
 *
 * Returns the updated SeatingOrder with all assignments.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, orderId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    // Chapter admin can only modify their own chapter
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse body — preserveLocked defaults to true
    let preserveLocked = true;
    try {
      const body = await request.json();
      if (typeof body?.preserveLocked === "boolean") {
        preserveLocked = body.preserveLocked;
      }
    } catch {
      // No body or invalid JSON — use defaults
    }

    // Fetch the SeatingOrder and verify it belongs to this chapter
    const order = await prisma.seatingOrder.findUnique({
      where: { id: orderId },
      include: {
        assignments: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Seating order not found" },
        { status: 404 }
      );
    }

    if (order.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (order.status !== "DRAFT") {
      return NextResponse.json(
        { error: "Can only randomize a DRAFT seating order" },
        { status: 400 }
      );
    }

    // Fetch active members for this chapter
    const activeMembers = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: { id: true },
    });

    // Fetch avoidance pairs for this chapter
    const avoidancePairs = await prisma.seatingAvoidancePair.findMany({
      where: { chapterId },
      select: { memberAId: true, memberBId: true },
    });

    // Fetch layout defaults for this chapter to compute physical 2D adjacency
    const layoutDefaults = await prisma.seatingLayoutDefaults.findUnique({
      where: { chapterId },
    });
    const layout = layoutDefaults
      ? {
          ltSeats: layoutDefaults.ltSeats,
          innerPerSide: layoutDefaults.innerPerSide,
          middlePerSide: layoutDefaults.middlePerSide,
          outerPerSide: layoutDefaults.outerPerSide,
        }
      : undefined;

    // Build the Assignment[] for the pure function
    // If preserveLocked === false, treat all seats as FREE (except visitor anchors)
    const assignments: Assignment[] = order.assignments.map((a) => ({
      seatNumber: a.seatNumber,
      assignmentType: preserveLocked
        ? (a.assignmentType as Assignment["assignmentType"])
        : a.isVisitorAnchor
          ? "EMPTY"
          : "FREE",
      memberId: a.memberId,
      roleDefinitionId: a.roleDefinitionId,
      isVisitorAnchor: a.isVisitorAnchor,
    }));

    // Run the pure randomize function
    let result;
    try {
      result = randomize({
        assignments,
        activeMembers: activeMembers.map((m) => m.id),
        avoidancePairs,
        layout,
      });
    } catch (err) {
      if (err instanceof Error) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    // Persist: delete all existing assignments and create new ones in a
    // single transaction to avoid partial-update states
    const updatedOrder = await prisma.$transaction(async (tx) => {
      await tx.seatingAssignment.deleteMany({
        where: { orderId },
      });

      await tx.seatingAssignment.createMany({
        data: result.assignments.map((a) => ({
          orderId,
          seatNumber: a.seatNumber,
          assignmentType: a.assignmentType,
          memberId: a.memberId,
          roleDefinitionId: a.roleDefinitionId,
          isVisitorAnchor: a.isVisitorAnchor,
        })),
      });

      return tx.seatingOrder.findUnique({
        where: { id: orderId },
        include: {
          assignments: {
            orderBy: { seatNumber: "asc" },
          },
        },
      });
    });

    return NextResponse.json({ data: updatedOrder });
  } catch (error) {
    console.error("Error randomizing seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
