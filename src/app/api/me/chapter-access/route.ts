import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import {
  ensurePrimaryChapterAccess,
  listAccessibleChapters,
} from "@/lib/chapter-access";
import { prisma } from "@/lib/prisma";

/**
 * GET lists the authenticated chapter administrator's already-granted
 * chapters. It never repairs/copies credentials or creates support access.
 *
 * POST previously let a chapter administrator self-grant a second chapter and
 * copied its credentials/modules. It is retired until a separately reviewed,
 * auditable Super Admin grant workflow exists.
 */
export async function GET() {
  try {
    const session = await auth();
    const authorization = await authorizePlatformAction(
      session,
      "chapter-access.list",
    );
    if (!authorization.ok) return authorization.response;

    if (authorization.actor.role === "SUPER_ADMIN") {
      return NextResponse.json({
        data: [],
        meta: { note: "Super admins use the global chapter picker" },
      });
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: authorization.actor.userId },
      select: { chapterId: true },
    });
    if (dbUser?.chapterId) {
      await ensurePrimaryChapterAccess(authorization.actor.userId, dbUser.chapterId);
    }

    const chapters = await listAccessibleChapters(
      authorization.actor.userId,
      authorization.actor.chapterId,
    );
    return NextResponse.json({ data: chapters });
  } catch (error) {
    console.error("Error listing chapter access:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST() {
  const session = await auth();
  const authorization = await authorizePlatformAction(
    session,
    "chapter-access.manage",
  );
  if (!authorization.ok) return authorization.response;
  return NextResponse.json(
    { error: "Self-service chapter grants are disabled" },
    { status: 410 },
  );
}
