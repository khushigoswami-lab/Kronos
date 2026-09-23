import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { seatingOrderUpdateSchema } from "@/lib/validations/seating";
import { ZodError } from "zod";

type RouteParams = { params: Promise<{ chapterId: string; orderId: string }> };

// GET /api/chapters/:chapterId/seating/:orderId
// Returns the order with assignments (includes resolved member + role data).
export async function GET(request: NextRequest, { params }: RouteParams) {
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

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const order = await prisma.seatingOrder.findUnique({
      where: { id: orderId, chapterId },
      include: {
        assignments: {
          orderBy: { seatNumber: "asc" },
          include: {
            member: {
              select: { id: true, firstName: true, lastName: true },
            },
            roleDefinition: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Seating order not found" }, { status: 404 });
    }

    return NextResponse.json({ data: order });
  } catch (error) {
    console.error("Error fetching seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/seating/:orderId
// Replaces all assignments atomically. Only works on DRAFT orders.
export async function PUT(request: NextRequest, { params }: RouteParams) {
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

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const existingOrder = await prisma.seatingOrder.findUnique({
      where: { id: orderId, chapterId },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Seating order not found" }, { status: 404 });
    }

    if (existingOrder.status !== "DRAFT") {
      return NextResponse.json(
        { error: "Cannot modify a published order" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const data = seatingOrderUpdateSchema.parse(body);

    // Atomically: delete all existing assignments, create the new set, optionally update monthLabel
    const updatedOrder = await prisma.$transaction(async (tx) => {
      await tx.seatingAssignment.deleteMany({ where: { orderId } });

      return tx.seatingOrder.update({
        where: { id: orderId },
        data: {
          monthLabel: data.monthLabel ?? existingOrder.monthLabel,
          assignments: {
            create: data.assignments.map((a) => ({
              seatNumber: a.seatNumber,
              assignmentType: a.assignmentType,
              memberId: a.memberId ?? null,
              roleDefinitionId: a.roleDefinitionId ?? null,
              isVisitorAnchor: a.isVisitorAnchor,
            })),
          },
        },
        include: {
          assignments: {
            orderBy: { seatNumber: "asc" },
            include: {
              member: {
                select: { id: true, firstName: true, lastName: true },
              },
              roleDefinition: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
        },
      });
    });

    return NextResponse.json({ data: updatedOrder });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/chapters/:chapterId/seating/:orderId
// Deletes a DRAFT order only. Returns 403 if status is PUBLISHED.
export async function DELETE(request: NextRequest, { params }: RouteParams) {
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

    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const existingOrder = await prisma.seatingOrder.findUnique({
      where: { id: orderId, chapterId },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Seating order not found" }, { status: 404 });
    }

    if (existingOrder.status !== "DRAFT") {
      return NextResponse.json(
        { error: "Cannot delete a published order" },
        { status: 403 }
      );
    }

    await prisma.seatingOrder.delete({ where: { id: orderId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
