import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userCanAccessChapter } from "@/lib/chapter-access";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";

/**
 * POST /api/me/chapter-access/switch
 * Body: { chapterId: string }
 *
 * Validates the user may access the chapter. Client must then call
 * `update({ chapterId })` from next-auth so the JWT active chapter updates.
 * This route returns chapter details for navigation.
 */
export async function POST(request: NextRequest) {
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

    const body = await request.json().catch(() => ({}));
    const chapterId =
      typeof body.chapterId === "string" ? body.chapterId.trim() : "";

    if (!chapterId) {
      return NextResponse.json({ error: "chapterId required" }, { status: 400 });
    }

    const allowed = await userCanAccessChapter(
      authorization.actor.userId,
      authorization.actor.role,
      chapterId,
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true, name: true, slug: true, status: true },
    });

    if (!chapter || chapter.status !== "ACTIVE") {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    return NextResponse.json({ data: chapter });
  } catch (error) {
    console.error("Error switching chapter:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
