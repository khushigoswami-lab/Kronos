import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/seating
// Returns: { draft: SeatingOrder | null, published: SeatingOrder | null }
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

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

    // Fetch most recent DRAFT and most recent PUBLISHED in parallel
    const includeAssignments = {
      include: {
        assignments: {
          orderBy: { seatNumber: "asc" as const },
          include: {
            member: { select: { id: true, firstName: true, lastName: true } },
            roleDefinition: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    };

    const [draft, published] = await Promise.all([
      prisma.seatingOrder.findFirst({
        where: { chapterId, status: "DRAFT" },
        orderBy: { createdAt: "desc" },
        ...includeAssignments,
      }),
      prisma.seatingOrder.findFirst({
        where: { chapterId, status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        ...includeAssignments,
      }),
    ]);

    function mapOrder(order: typeof draft) {
      if (!order) return null;
      return {
        ...order,
        assignments: order.assignments.map((a) => ({
          seatNumber: a.seatNumber,
          assignmentType: a.assignmentType,
          member: a.member ?? null,
          role: a.roleDefinition
            ? { id: a.roleDefinition.id, name: a.roleDefinition.name, slug: a.roleDefinition.slug }
            : null,
          isVisitorAnchor: a.isVisitorAnchor,
        })),
      };
    }

    return NextResponse.json({ draft: mapOrder(draft), published: mapOrder(published) });
  } catch (error) {
    console.error("Error fetching seating orders:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/chapters/:chapterId/seating
// Creates a new DRAFT. If ?from=published, seeds assignments from current PUBLISHED order.
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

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

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from");
    const fromPublished = fromParam === "published";
    const fromOrderId = fromParam && fromParam !== "published" ? fromParam : null;

    // Guard: reject blank draft creation if a draft already exists
    const existingDraft = await prisma.seatingOrder.findFirst({
      where: { chapterId, status: "DRAFT" },
      select: { id: true },
    });
    if (existingDraft && !fromPublished && !fromOrderId) {
      return NextResponse.json(
        { error: "A draft already exists. Reset it before creating a new one." },
        { status: 409 },
      );
    }

    if (fromOrderId) {
      // Clone from a specific published order (by ID)
      const sourceOrder = await prisma.seatingOrder.findUnique({
        where: { id: fromOrderId, chapterId, status: "PUBLISHED" },
        include: { assignments: true },
      });

      if (!sourceOrder) {
        return NextResponse.json(
          { error: "Source order not found" },
          { status: 404 }
        );
      }

      if (existingDraft) {
        await prisma.seatingAssignment.deleteMany({
          where: { orderId: existingDraft.id },
        });
        const updatedOrder = await prisma.seatingOrder.update({
          where: { id: existingDraft.id },
          data: {
            monthLabel: sourceOrder.monthLabel,
            assignments: {
              create: sourceOrder.assignments.map((a) => ({
                seatNumber: a.seatNumber,
                assignmentType: a.assignmentType,
                memberId: a.memberId,
                roleDefinitionId: a.roleDefinitionId,
                isVisitorAnchor: a.isVisitorAnchor,
              })),
            },
          },
          include: { assignments: true },
        });
        return NextResponse.json({ data: updatedOrder }, { status: 200 });
      }

      const newOrder = await prisma.seatingOrder.create({
        data: {
          chapterId,
          status: "DRAFT",
          monthLabel: sourceOrder.monthLabel,
          assignments: {
            create: sourceOrder.assignments.map((a) => ({
              seatNumber: a.seatNumber,
              assignmentType: a.assignmentType,
              memberId: a.memberId,
              roleDefinitionId: a.roleDefinitionId,
              isVisitorAnchor: a.isVisitorAnchor,
            })),
          },
        },
        include: { assignments: true },
      });

      return NextResponse.json({ data: newOrder }, { status: 201 });
    }

    if (fromPublished) {
      // Seed assignments from the current PUBLISHED order
      const publishedOrder = await prisma.seatingOrder.findFirst({
        where: { chapterId, status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        include: { assignments: true },
      });

      if (!publishedOrder) {
        return NextResponse.json(
          { error: "No published order found to seed from" },
          { status: 404 }
        );
      }

      if (existingDraft) {
        await prisma.seatingAssignment.deleteMany({
          where: { orderId: existingDraft.id },
        });
        const updatedOrder = await prisma.seatingOrder.update({
          where: { id: existingDraft.id },
          data: {
            monthLabel: publishedOrder.monthLabel,
            assignments: {
              create: publishedOrder.assignments.map((a) => ({
                seatNumber: a.seatNumber,
                assignmentType: a.assignmentType,
                memberId: a.memberId,
                roleDefinitionId: a.roleDefinitionId,
                isVisitorAnchor: a.isVisitorAnchor,
              })),
            },
          },
          include: { assignments: true },
        });
        return NextResponse.json({ data: updatedOrder }, { status: 200 });
      }

      const newOrder = await prisma.seatingOrder.create({
        data: {
          chapterId,
          status: "DRAFT",
          monthLabel: publishedOrder.monthLabel,
          assignments: {
            create: publishedOrder.assignments.map((a) => ({
              seatNumber: a.seatNumber,
              assignmentType: a.assignmentType,
              memberId: a.memberId,
              roleDefinitionId: a.roleDefinitionId,
              isVisitorAnchor: a.isVisitorAnchor,
            })),
          },
        },
        include: { assignments: true },
      });

      return NextResponse.json({ data: newOrder }, { status: 201 });
    }

    // Empty draft
    const newOrder = await prisma.seatingOrder.create({
      data: {
        chapterId,
        status: "DRAFT",
      },
      include: { assignments: true },
    });

    return NextResponse.json({ data: newOrder }, { status: 201 });
  } catch (error) {
    console.error("Error creating seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
