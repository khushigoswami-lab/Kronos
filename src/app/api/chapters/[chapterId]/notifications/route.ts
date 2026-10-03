import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/[chapterId]/notifications
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(
      await auth(),
      chapterId,
      "notification.read",
    );
    if (!authorization.ok) return authorization.response;

    const notifications = await prisma.notification.findMany({
      where: {
        chapterId,
        OR: [{ userId: authorization.actor.userId }, { userId: null }],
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
