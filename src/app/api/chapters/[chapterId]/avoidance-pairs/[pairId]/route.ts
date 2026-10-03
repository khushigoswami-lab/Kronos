import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string; pairId: string }> };

// ─── DELETE /api/chapters/:chapterId/avoidance-pairs/:pairId ─────────────────
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, pairId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "seating.edit");
    if (!authorization.ok) return authorization.response;

    if (session?.user?.role !== "SUPER_ADMIN" && !(session?.user?.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    const pair = await prisma.seatingAvoidancePair.findUnique({
      where: { id: pairId },
    });

    if (!pair || pair.chapterId !== chapterId) {
      return NextResponse.json(
        { error: "Avoidance pair not found" },
        { status: 404 },
      );
    }

    await prisma.seatingAvoidancePair.delete({ where: { id: pairId } });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Error deleting avoidance pair:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
