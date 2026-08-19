import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

const patchSchema = z.object({
  read: z.literal(true),
});

function canAccessChapter(
  user: { role: string; chapterId?: string | null },
  chapterId: string,
): boolean {
  return user.role === "SUPER_ADMIN" || user.chapterId === chapterId;
}

// PATCH /api/chapters/[chapterId]/notifications/[id]
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canAccessChapter(session.user, chapterId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const existing = await prisma.notification.findFirst({
      where: {
        id,
        chapterId,
        OR: [{ userId: session.user.id }, { userId: null }],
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
