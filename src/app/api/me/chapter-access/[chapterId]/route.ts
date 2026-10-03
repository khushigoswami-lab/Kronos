import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";

type RouteParams = { params: Promise<{ chapterId: string }> };

/**
 * DELETE /api/me/chapter-access/:chapterId — remove a supporting chapter link.
 * Cannot remove PRIMARY (home) chapter.
 */
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizePlatformAction(session, "chapter-access.list");
    if (!authorization.ok) return authorization.response;
    if (authorization.actor.role !== "CHAPTER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { chapterId } = await params;

    const row = await prisma.userChapterAccess.findUnique({
      where: {
        userId_chapterId: { userId: authorization.actor.userId, chapterId },
      },
    });

    if (!row) {
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }

    if (row.kind === "PRIMARY") {
      return NextResponse.json(
        { error: "Cannot remove your primary chapter" },
        { status: 400 },
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: authorization.actor.userId },
      select: { chapterId: true },
    });
    if (dbUser?.chapterId === chapterId) {
      return NextResponse.json(
        { error: "Cannot remove your primary chapter" },
        { status: 400 },
      );
    }

    await prisma.userChapterAccess.delete({
      where: { id: row.id },
    });

    return NextResponse.json({ data: { removed: chapterId } });
  } catch (error) {
    console.error("Error removing supporting chapter:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
