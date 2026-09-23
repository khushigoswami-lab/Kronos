import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const session = await auth();

  if (!session?.user || (session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId)))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { publicToken: true },
  });

  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }

  return NextResponse.json({ publicToken: chapter.publicToken });
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const session = await auth();

  if (!session?.user || (session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId)))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = crypto.randomBytes(18).toString("base64url");

  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data: { publicToken: token },
    select: { publicToken: true, name: true },
  });

  return NextResponse.json({
    publicToken: chapter.publicToken,
    publicUrl: `/public/${chapter.publicToken}`,
  });
}
