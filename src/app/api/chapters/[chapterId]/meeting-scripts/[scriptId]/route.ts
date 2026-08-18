import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import { updateMeetingScriptSchema } from "@/lib/validations/president-dashboard";

type RouteParams = { params: Promise<{ chapterId: string; scriptId: string }> };

async function guard(chapterId: string) {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const access = await resolvePresidentAccess(chapterId, session.user);
  if (!access.canManage) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { userId: session.user.id };
}

// PATCH /api/chapters/:chapterId/meeting-scripts/:scriptId — edit/save a script.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, scriptId } = await params;
    const guarded = await guard(chapterId);
    if (guarded.error) return guarded.error;

    const body = await request.json().catch(() => null);
    const parsed = updateMeetingScriptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.meetingScript.findFirst({
      where: { id: scriptId, chapterId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Script not found" }, { status: 404 });
    }

    const script = await prisma.meetingScript.update({
      where: { id: scriptId },
      data: {
        ...(parsed.data.title !== undefined && { title: parsed.data.title }),
        ...(parsed.data.content !== undefined && { content: parsed.data.content }),
        updatedBy: guarded.userId,
      },
      select: {
        id: true,
        title: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        createdBy: true,
        updatedBy: true,
      },
    });

    return NextResponse.json({ data: script });
  } catch (error) {
    console.error("Error updating meeting script:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/meeting-scripts/:scriptId
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, scriptId } = await params;
    const guarded = await guard(chapterId);
    if (guarded.error) return guarded.error;

    const existing = await prisma.meetingScript.findFirst({
      where: { id: scriptId, chapterId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Script not found" }, { status: 404 });
    }

    await prisma.meetingScript.delete({ where: { id: scriptId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting meeting script:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
