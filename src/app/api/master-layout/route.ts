import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// GET /api/master-layout — list MasterLayouts for the current user's chapter.
// SUPER_ADMIN can pass `?chapterId=...` to read another chapter's library.
// Read-only in Phase A1; POST (create) lands in Phase A2.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const includeArchived = searchParams.get("includeArchived") === "true";

    let chapterId: string | null = null;
    if (session.user.role === "SUPER_ADMIN") {
      chapterId = requestedChapterId ?? session.user.chapterId ?? null;
    } else {
      if (requestedChapterId && requestedChapterId !== session.user.chapterId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      chapterId = session.user.chapterId ?? null;
    }

    if (!chapterId) {
      return NextResponse.json(
        { error: "No chapter context — set chapterId or assign user to a chapter" },
        { status: 400 },
      );
    }

    const layouts = await prisma.masterLayout.findMany({
      where: {
        chapterId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      select: {
        id: true,
        chapterId: true,
        name: true,
        description: true,
        thumbnailUrl: true,
        schemaVersion: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
        // `document` deliberately excluded from list view — it can be large.
        // Detail view at /api/master-layout/[id] returns it.
      },
      orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
    });

    return NextResponse.json({ layouts });
  } catch (err) {
    console.error("[GET /api/master-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
