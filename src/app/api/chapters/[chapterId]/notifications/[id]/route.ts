import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

const patchSchema = z.object({
  read: z.literal(true),
});

// PATCH /api/chapters/[chapterId]/notifications/[id]
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, id } = await params;
    const authorization = await authorizeChapterAction(
      await auth(),
      chapterId,
      "notification.acknowledge",
    );
    if (!authorization.ok) return authorization.response;

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const existing = await prisma.notification.findFirst({
      where: {
        id,
        chapterId,
        OR: [{ userId: authorization.actor.userId }, { userId: null }],
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { readAt: existing.readAt ?? new Date() },
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error("Error marking notification read:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
