import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";

import { requirePublicPin } from "@/lib/public-pin";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: { firstName: "asc" },
  });

  return NextResponse.json({ data: members });
}
