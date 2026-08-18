import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import { createMeetingScriptSchema } from "@/lib/validations/president-dashboard";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/meeting-scripts — list saved scripts.
// POST — create a new script. Both manager-only (President / role holders /
// SUPER_ADMIN). Meeting scripts are internal President material, so plain
// member logins get no read access here.
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const scripts = await prisma.meetingScript.findMany({
      where: { chapterId },
      orderBy: { updatedAt: "desc" },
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

    return NextResponse.json({ data: scripts });
  } catch (error) {
    console.error("Error fetching meeting scripts:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createMeetingScriptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const script = await prisma.meetingScript.create({
      data: {
        chapterId,
        title: parsed.data.title,
        content: parsed.data.content,
        createdBy: session.user.id,
        updatedBy: session.user.id,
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

    return NextResponse.json({ data: script }, { status: 201 });
  } catch (error) {
    console.error("Error creating meeting script:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
