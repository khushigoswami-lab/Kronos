import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

function canAccessChapter(
  user: { role: string; chapterId?: string | null },
  chapterId: string,
): boolean {
  return user.role === "SUPER_ADMIN" || user.chapterId === chapterId;
}

// GET /api/chapters/[chapterId]/notifications
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canAccessChapter(session.user, chapterId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const notifications = await prisma.notification.findMany({
      where: {
        chapterId,
        OR: [{ userId: session.user.id }, { userId: null }],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ data: notifications });
  } catch (error) {
    console.error("Error listing notifications:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
