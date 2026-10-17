import { NextRequest, NextResponse } from "next/server";
import path from "path";
import crypto from "crypto";
import { mkdir, writeFile, unlink } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requirePublicPin, getClientIp } from "@/lib/public-pin";
import {
  loadPublicRntLock, readRntBody, RntBodyTooLarge, RNT_MAX_UPLOAD_BYTES, rntSwapSummarySchema,
  loadLockedMemberStats, RntLockedMetricsError,
  validatePptxUploadBytes,
} from "@/lib/rnt-public";

export const runtime = "nodejs";
export const maxDuration = 120;

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const pinBlock = await requirePublicPin(req, chapter, { requireConfiguredPin: true });
    if (pinBlock) return pinBlock;

    const { meetingDate: nextMeetingDate, lock, scheduledIso, formatted } = await loadPublicRntLock(chapter);
    if (!lock) {
      return NextResponse.json(
        {
          error: "R&T editing is locked until the meeting lock finishes",
          meetingDate: nextMeetingDate,
          opensAt: formatted,
          opensAtIso: scheduledIso,
        },
        { status: 409 },
      );
    }

    const declaredLength = req.headers.get("content-length");
    if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > RNT_MAX_UPLOAD_BYTES + 1024 * 1024)) {
      return NextResponse.json({ error: "Presentation exceeds 100 MB" }, { status: 413 });
    }
    const multipart = await readRntBody(req.body, RNT_MAX_UPLOAD_BYTES + 1024 * 1024);
    const formData = await new Response(new Uint8Array(multipart), { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { error: "Invalid multipart form data" },
        { status: 400 },
      );
    }

    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Presentation file is required" },
        { status: 400 },
      );
    }

    const fileObj = file as File;
    const fileName = fileObj.name || "presentation.pptx";
    if (fileObj.size > RNT_MAX_UPLOAD_BYTES) return NextResponse.json({ error: "Presentation exceeds 100 MB" }, { status: 413 });
    const arrayBuffer = await fileObj.arrayBuffer();
    const fileBuf = Buffer.from(arrayBuffer);

    // SC3: Real .pptx check, reject renamed PDFs or corrupted files
    const validation = validatePptxUploadBytes(fileBuf, fileName);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 },
      );
    }

    // SC5: Numbers strictly from the locked report (before lock.completedAt)
    const memberStats = await loadLockedMemberStats(chapter.id, lock.completedAt);

    // Forward to ppt-service /rnt-swap engine
    const forwardData = new FormData();
    forwardData.append(
      "file",
      new Blob([fileBuf], {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
      fileName,
    );
    forwardData.append("stats", JSON.stringify(memberStats));

    const swapRes = await fetch(`${PPT_SERVICE_URL}/rnt-swap`, {
      method: "POST",
      body: forwardData,
      signal: AbortSignal.timeout(120000),
      redirect: "error",
    });

    if (!swapRes.ok) {
      return NextResponse.json({ error: "R&T swap engine refused the presentation" }, { status: 502 });
    }
    const summaryHeader = swapRes.headers.get("x-rnt-swap-summary");
    if (!summaryHeader || summaryHeader.length > 16000) return NextResponse.json({ error: "Invalid swap response" }, { status: 502 });
    const parsed = rntSwapSummarySchema.safeParse(JSON.parse(summaryHeader));
    if (!parsed.success) return NextResponse.json({ error: "Invalid swap response" }, { status: 502 });
    const swapResult = parsed.data;
    const swappedDeckBuf = await readRntBody(swapRes.body, RNT_MAX_UPLOAD_BYTES);
    if (!validatePptxUploadBytes(swappedDeckBuf, "presentation.pptx").ok) return NextResponse.json({ error: "Invalid swapped presentation" }, { status: 502 });
    const downloadId = crypto.randomUUID();

    const storageDir = path.join(process.cwd(), "uploads", "rnt-swap");
    await mkdir(storageDir, { recursive: true });
    await writeFile(path.join(storageDir, `${downloadId}.pptx`), swappedDeckBuf);

    // Durable log contains counts and safe metadata, never member lists or the public token.
    const ip = getClientIp(req);
    try {
    await prisma.rntUploadLog.create({
      data: {
        id: downloadId,
        chapterId: chapter.id,
        ip,
        fileName: "presentation.pptx",
        fileSize: fileBuf.length,
        downloadId,
        meetingDate: nextMeetingDate,
        lockedAt: lock.completedAt,
        swappedCount: swapResult.swapped?.length ?? 0,
        notFoundCount: swapResult.notFound?.length ?? 0,
        unchangedCount: swapResult.unchanged?.length ?? 0,
        duplicatesCount: swapResult.duplicates?.length ?? 0,
        slidesSkippedCount: swapResult.slidesSkipped.length,
      },
    });

    } catch {
      await unlink(path.join(storageDir, `${downloadId}.pptx`)).catch(() => undefined);
      throw new Error("Upload log write failed");
    }

    // SC2 & SC6: Return swapped/missed lists, meeting date, lock time, downloadId
    return NextResponse.json({
      status: "ok",
      downloadId,
      meetingDate: nextMeetingDate,
      lockedAt: lock.completedAt.toISOString(),
      swapped: swapResult.swapped ?? [],
      notFound: swapResult.notFound ?? [],
      unchanged: swapResult.unchanged ?? [],
      duplicates: swapResult.duplicates ?? [],
      slidesSkipped: swapResult.slidesSkipped.length,
    });
  } catch (err) {
    if (err instanceof RntBodyTooLarge) return NextResponse.json({ error: "Presentation exceeds 100 MB" }, { status: 413 });
    if (err instanceof RntLockedMetricsError) return NextResponse.json({
      error: "Locked report contains incomplete or invalid metrics. No slide values were changed; ask a chapter administrator to check the report.",
    }, { status: 409 });
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
