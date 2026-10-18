import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { getChapterPin } from "@/lib/public-pin";

type RouteParams = { params: Promise<{ chapterId: string }> };

// Share authority follows the scoreboard read, without granting settings access.
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const access = await authorizeChapterAction(session, chapterId, "traffic-lights.read");
    if (!access.ok) return access.response;

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { name: true, slug: true, settings: true },
    });
    if (!chapter) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });

    return NextResponse.json({ data: {
      chapterName: chapter.name,
      publicPath: `/public/${encodeURIComponent(chapter.slug)}`,
      publicPin: getChapterPin(chapter.settings),
    } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Public scoreboard share unavailable" }, { status: 500 });
  }
}
