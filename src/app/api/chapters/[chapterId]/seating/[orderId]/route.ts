import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { seatingOrderUpdateSchema } from "@/lib/validations/seating";
import { ZodError } from "zod";
import { mapSeatingOrder } from "@/lib/seating/api-contract";
import { replaceDraftAssignments, SeatingError } from "@/lib/seating/draft-store";
import { userMayEditSeating } from "@/lib/seating/seating-access";
import { z } from "zod";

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

    return NextResponse.json({ data: mapSeatingOrder(order) });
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
      !(await userMayEditSeating(session.user, chapterId))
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

    const updatedOrder = await replaceDraftAssignments({
      chapterId, orderId, expectedUpdatedAt: data.expectedUpdatedAt,
      assignments: data.assignments, monthLabel: data.monthLabel,
    });

    return NextResponse.json({ data: updatedOrder });
  } catch (error) {
    if (error instanceof SeatingError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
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
      !(await userMayEditSeating(session.user, chapterId))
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

    const parsed = z.object({ expectedUpdatedAt: z.string().datetime() }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new SeatingError(400, "Refresh seating before resetting: a valid draft version is required.");
    const deleted = await prisma.seatingOrder.deleteMany({
      where: { id: orderId, chapterId, status: "DRAFT", updatedAt: new Date(parsed.data.expectedUpdatedAt) },
    });
    if (deleted.count !== 1) throw new SeatingError(409, "Seating changed since it was loaded. Refresh before resetting.");

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error deleting seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
