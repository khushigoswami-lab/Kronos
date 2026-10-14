import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { submitMeetingRegistrationSchema } from "@/lib/validations/meeting-registration";
import { parseCalendarDate } from "@/lib/dates/calendar-date";

import { requirePublicPin } from "@/lib/public-pin";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

// GET current RSVP for a member + meeting date
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;
  const meetingDateParam = new URL(request.url).searchParams.get("meetingDate");
  const meetingDate = meetingDateParam ? parseCalendarDate(meetingDateParam) : null;
  if (!meetingDate) {
    return NextResponse.json(
      { error: "meetingDate is required (YYYY-MM-DD)" },
      { status: 400 },
    );
  }

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, company: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const registration = await prisma.meetingRegistration.findUnique({
    where: { memberId_meetingDate: { memberId, meetingDate } },
    select: { response: true, submittedAt: true, updatedAt: true },
  });

  return NextResponse.json({
    data: {
      member: {
        id: member.id,
        name: `${member.firstName} ${member.lastName}`.trim(),
        company: member.company,
      },
      meetingDate: meetingDateParam,
      registration: registration
        ? {
            response: registration.response,
            submittedAt: registration.submittedAt.toISOString(),
            updatedAt: registration.updatedAt.toISOString(),
          }
        : null,
    },
  });
}

// POST submit or update RSVP
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = submitMeetingRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const meetingDate = parseCalendarDate(parsed.data.meetingDate);
  if (!meetingDate) {
    return NextResponse.json({ error: "Invalid meetingDate (YYYY-MM-DD)" }, { status: 400 });
  }

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const registration = await prisma.meetingRegistration.upsert({
    where: { memberId_meetingDate: { memberId, meetingDate } },
    create: {
      chapterId: chapter.id,
      memberId,
      meetingDate,
      response: parsed.data.response,
    },
    update: {
      response: parsed.data.response,
    },
    select: {
      response: true,
      submittedAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({
    data: {
      meetingDate: parsed.data.meetingDate,
      response: registration.response,
      submittedAt: registration.submittedAt.toISOString(),
      updatedAt: registration.updatedAt.toISOString(),
    },
  });
}
