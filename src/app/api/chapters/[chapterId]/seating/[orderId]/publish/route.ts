import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string; orderId: string }> };

// POST /api/chapters/:chapterId/seating/:orderId/publish
// Transitions a DRAFT SeatingOrder to PUBLISHED.
// Once published, the order is immutable — re-publishing requires a new DRAFT.
export async function POST(
  _req: NextRequest,
  { params }: RouteParams
) {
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

    // Super admin can publish any chapter's order; chapter admin only their own
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const order = await prisma.seatingOrder.findUnique({ where: { id: orderId } });

    if (!order || order.chapterId !== chapterId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (order.status !== "DRAFT") {
      return NextResponse.json(
        { error: "Only DRAFT orders can be published" },
        { status: 400 }
      );
    }

    const published = await prisma.seatingOrder.update({
      where: { id: orderId },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });

    return NextResponse.json(published);
  } catch (error) {
    console.error("Error publishing seating order:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
