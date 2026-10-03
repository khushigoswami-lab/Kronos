import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  MEETING_BUILD_TRANSITIONS,
  transitionMeetingBuildSchema,
} from "@/lib/validations/showrunner";

type RouteParams = {
  params: Promise<{ chapterId: string; buildId: string }>;
};

// PATCH /api/chapters/:chapterId/meeting-builds/:buildId
// Advance a meeting build along PLANNED → BUILDING → READY → REVIEWED
// (Showrunner only). The transition is stamped with the acting user.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, buildId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json().catch(() => null);
    const parsed = transitionMeetingBuildSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.meetingBuild.findFirst({
      where: { id: buildId, chapterId },
      select: { id: true, status: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Meeting build not found" }, { status: 404 });
    }

    const allowed = MEETING_BUILD_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(parsed.data.status)) {
      return NextResponse.json(
        {
          error: `Cannot transition ${existing.status} → ${parsed.data.status}`,
          allowed,
        },
        { status: 400 },
      );
    }

    const now = new Date();
    const stamp: Record<string, unknown> = {};
    if (parsed.data.status === "BUILDING") {
      stamp.startedBy = authorization.actor.userId;
      stamp.startedAt = now;
    } else if (parsed.data.status === "READY") {
      stamp.readyBy = authorization.actor.userId;
      stamp.readyAt = now;
    } else {
      stamp.reviewedBy = authorization.actor.userId;
      stamp.reviewedAt = now;
    }

    const build = await prisma.meetingBuild.update({
      where: { id: buildId },
      data: { status: parsed.data.status, ...stamp },
      select: {
        id: true,
        meetingDate: true,
        status: true,
        startedBy: true,
        startedAt: true,
        readyBy: true,
        readyAt: true,
        reviewedBy: true,
        reviewedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      data: {
        ...build,
        meetingDate: build.meetingDate.toISOString().slice(0, 10),
        startedAt: build.startedAt?.toISOString() ?? null,
        readyAt: build.readyAt?.toISOString() ?? null,
        reviewedAt: build.reviewedAt?.toISOString() ?? null,
        createdAt: build.createdAt.toISOString(),
        updatedAt: build.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error advancing meeting build:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
