import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { saveFile, validateFile, FileCategory } from "@/lib/upload";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const memberId = formData.get("memberId") as string | null;
  const category = formData.get("category") as FileCategory | null;
  const index = formData.get("index") as string | null;

  if (!file || !memberId || !category) {
    return NextResponse.json(
      { error: "file, memberId, and category are required" },
      { status: 400 }
    );
  }

  // Verify member belongs to this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  // Validate file
  const validationError = validateFile(file, category);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const url = await saveFile(
    file, chapter.id, memberId, category,
    index ? parseInt(index, 10) : undefined
  );

  return NextResponse.json({ url });
}
