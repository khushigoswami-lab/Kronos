import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";

import { requirePublicPin } from "@/lib/public-pin";

interface RouteParams {
  params: Promise<{ token: string; memberId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true, status: true },
  });

  if (!member) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const latestScore = await prisma.monthlyScore.findFirst({
    where: { memberId, chapterId: chapter.id },
    orderBy: { month: "desc" },
  });

  const scores = await prisma.monthlyScore.findMany({
    where: { memberId, chapterId: chapter.id },
    orderBy: { month: "desc" },
    take: 6,
  });

  const headers = new Headers();
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "private, no-store");

  return NextResponse.json({
    data: {
      member: {
        id: member.id,
        name: `${member.firstName} ${member.lastName}`.trim(),
        status: member.status,
      },
      chapter: { name: chapter.name },
      latestScore,
      scoreHistory: scores,
    },
  }, { headers });
}
