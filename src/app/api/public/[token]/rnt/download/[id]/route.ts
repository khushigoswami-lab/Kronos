import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { lstat, readFile } from "fs/promises";
import { resolveChapterByToken } from "@/lib/public-token";
import { requirePublicPin } from "@/lib/public-pin";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await params;
    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const pinBlock = await requirePublicPin(req, chapter, { requireConfiguredPin: true });
    if (pinBlock) return pinBlock;

    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid download ID" }, { status: 400 });
    }

    const log = await prisma.rntUploadLog.findFirst({
      where: { chapterId: chapter.id, downloadId: id },
      select: { createdAt: true },
    });
    if (!log) return NextResponse.json({ error: "Swapped presentation not found or expired" }, { status: 404 });
    const age = Date.now() - log.createdAt.getTime();
    if (!Number.isFinite(age) || age < 0 || age >= MAX_AGE_MS) {
      return NextResponse.json({ error: "This download link has expired (24 hour retention period)" }, { status: 410 });
    }

    const filePath = path.join(process.cwd(), "uploads", "rnt-swap", `${id}.pptx`);

    let fileStat;
    try {
      fileStat = await lstat(filePath);
    } catch {
      return NextResponse.json(
        { error: "Swapped presentation not found or expired" },
        { status: 404 },
      );
    }

    if (!fileStat.isFile() || fileStat.size > 100 * 1024 * 1024) {
      return NextResponse.json(
        { error: "This download link has expired (24 hour retention period)" },
        { status: 410 },
      );
    }

    const fileBuf = await readFile(filePath);
    const cleanChapterName = chapter.slug.replace(/[^a-zA-Z0-9_-]/g, "_");
    const downloadFilename = `BNI_${cleanChapterName}_RNT_Swapped.pptx`;

    return new NextResponse(fileBuf, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${downloadFilename}"`,
        "Content-Length": String(fileBuf.length),
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
