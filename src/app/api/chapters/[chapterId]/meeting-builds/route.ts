import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import {
  createMeetingBuildSchema,
  type CreateMeetingBuildInput,
} from "@/lib/validations/showrunner";

type RouteParams = { params: Promise<{ chapterId: string }> };

const BUILD_SELECT = {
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
} as const;

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function serializeBuild(build: {
  meetingDate: Date;
  startedAt: Date | null;
  readyAt: Date | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown;
}) {
  return {
    ...build,
    meetingDate: toDateOnlyIso(build.meetingDate),
    startedAt: build.startedAt?.toISOString() ?? null,
    readyAt: build.readyAt?.toISOString() ?? null,
    reviewedAt: build.reviewedAt?.toISOString() ?? null,
    createdAt: build.createdAt.toISOString(),
    updatedAt: build.updatedAt.toISOString(),
  };
}

// GET /api/chapters/:chapterId/meeting-builds — upcoming meeting builds.
// POST — start a build for a meeting date (Showrunner only).
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.read");
    if (!authorization.ok) return authorization.response;

    const builds = await prisma.meetingBuild.findMany({
      where: { chapterId },
      orderBy: [{ meetingDate: "desc" }, { createdAt: "asc" }],
      take: 20,
      select: BUILD_SELECT,
    });

    return NextResponse.json({
      data: builds.map((b) => serializeBuild(b as Parameters<typeof serializeBuild>[0])),
      canManage: authorization.actor.capabilities.includes("meeting.build.edit"),
      isPresident: authorization.actor.isPresident ?? false,
    });
  } catch (error) {
    console.error("Error fetching meeting builds:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json().catch(() => null);
    const parsed = createMeetingBuildSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const input: CreateMeetingBuildInput = parsed.data;

    const meetingDate = parseCalendarDate(input.meetingDate);
    if (!meetingDate) {
      return NextResponse.json({ error: "Invalid meetingDate (YYYY-MM-DD)" }, { status: 400 });
    }

    // Start = create the build if it doesn't exist yet (PLANNED → BUILDING),
    // or advance an existing PLANNED build. Already-started builds are idempotent.
    const existing = await prisma.meetingBuild.findUnique({
      where: { chapterId_meetingDate: { chapterId, meetingDate } },
      select: { id: true, status: true },
    });
    if (existing && existing.status !== "PLANNED") {
      const build = await prisma.meetingBuild.findUnique({
        where: { id: existing.id },
        select: BUILD_SELECT,
      });
      return NextResponse.json({
        data: serializeBuild(build as Parameters<typeof serializeBuild>[0]),
      });
    }

    const build = await prisma.meetingBuild.upsert({
      where: { chapterId_meetingDate: { chapterId, meetingDate } },
      create: {
        chapterId,
        meetingDate,
        status: "BUILDING",
        startedBy: authorization.actor.userId,
        startedAt: new Date(),
      },
      update: {
        status: "BUILDING",
        startedBy: authorization.actor.userId,
        startedAt: new Date(),
      },
      select: BUILD_SELECT,
    });

    return NextResponse.json(
      { data: serializeBuild(build as Parameters<typeof serializeBuild>[0]) },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error starting meeting build:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
