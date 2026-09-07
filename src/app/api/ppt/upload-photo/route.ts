import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  pptAuthErrorResponse,
  readRequestedChapterId,
  resolveAuthorizedPptChapter,
} from "@/lib/ppt/jobs/authorization";

function optionalFormString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

// POST /api/ppt/upload-photo — upload member photo for an authorized chapter member
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const memberId = formData.get("memberId") as string | null;
    const displayFirstName = optionalFormString(formData, "displayFirstName");
    const displayLastName = optionalFormString(formData, "displayLastName");
    const requestedChapterId =
      (typeof formData.get("chapterId") === "string"
        ? (formData.get("chapterId") as string)
        : null) ?? readRequestedChapterId(request.nextUrl.searchParams);

    if (!file || !memberId) {
      return NextResponse.json({ error: "File and memberId required" }, { status: 400 });
    }

    const authorization = await resolveAuthorizedPptChapter(
      session,
      requestedChapterId,
    );
    if (!authorization.ok) {
      return pptAuthErrorResponse(authorization);
    }

    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId: authorization.chapterId },
      select: { id: true },
    });
    if (!member) {
      // Do not leak whether the member exists in another chapter.
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) {
      return NextResponse.json({ error: "Invalid image format" }, { status: 400 });
    }

    const uploadDir = path.join(process.cwd(), "public", "uploads", "members");
    await mkdir(uploadDir, { recursive: true });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const filename = `${memberId}.${ext}`;
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, buffer);

    const photoUrl = `/uploads/members/${filename}`;
    const profileFields = {
      memberPhotoUrl: photoUrl,
      ...(displayFirstName ? { displayFirstName } : {}),
      ...(displayLastName ? { displayLastName } : {}),
    };
    await prisma.memberProfile.upsert({
      where: { memberId },
      create: { memberId, ...profileFields },
      update: profileFields,
    });

    return NextResponse.json({ photoUrl, filename });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
