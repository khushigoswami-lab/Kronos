import { NextRequest, NextResponse } from "next/server";
import path from "path";
import crypto from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { requirePublicPin } from "@/lib/public-pin";
import { findEffectiveRtLock } from "@/lib/bni-automation/rt-lock";
import { getNextMeetingDate } from "@/lib/meeting-registration/next-meeting-date";
import {
  computeScheduledLockTime,
  loadLockedMemberStats,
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

    const pinBlock = await requirePublicPin(req, chapter);
    if (pinBlock) return pinBlock;

    const nextMeetingDate = getNextMeetingDate(chapter.meetingDay);
    const lock = await findEffectiveRtLock(prisma, chapter.id, nextMeetingDate);

    // SC1: Before the lock, refuse uploads with 409 and report opening time
    if (!lock || !lock.completedAt) {
      const { scheduledIso, formatted } = computeScheduledLockTime(
        nextMeetingDate,
        chapter,
      );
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

    const formData = await req.formData().catch(() => null);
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
    });

    if (!swapRes.ok) {
      const errText = await swapRes.text();
      return NextResponse.json(
        { error: `R&T swap engine error: ${errText}` },
        { status: 502 },
      );
    }

    const swapResult = (await swapRes.json()) as {
      status: string;
      url: string;
      filename: string;
      swapped?: string[];
      notFound?: string[];
      unchanged?: string[];
      duplicates?: string[];
      slidesSkipped?: number;
    };

    // Download the resulting swapped deck from ppt-service to persist for 24h
    const deckFetch = await fetch(`${PPT_SERVICE_URL}${swapResult.url}`);
    if (!deckFetch.ok) {
      return NextResponse.json(
        { error: "Failed to retrieve swapped presentation from ppt-service" },
        { status: 502 },
      );
    }

    const swappedDeckBuf = Buffer.from(await deckFetch.arrayBuffer());
    const downloadId = crypto.randomUUID();

    const storageDir = path.join(process.cwd(), "uploads", "rnt-swap");
    await mkdir(storageDir, { recursive: true });
    await writeFile(path.join(storageDir, `${downloadId}.pptx`), swappedDeckBuf);

    // SC4: Write log row (time, IP, file name, counts)
    const forwardedHeader = req.headers.get("x-forwarded-for");
    const ip =
      forwardedHeader?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";

    await prisma.rntUploadLog.create({
      data: {
        id: downloadId,
        chapterId: chapter.id,
        token,
        ip,
        fileName,
        fileSize: fileBuf.length,
        downloadId,
        meetingDate: nextMeetingDate,
        lockedAt: lock.completedAt,
        swappedCount: swapResult.swapped?.length ?? 0,
        notFoundCount: swapResult.notFound?.length ?? 0,
        unchangedCount: swapResult.unchanged?.length ?? 0,
        duplicatesCount: swapResult.duplicates?.length ?? 0,
        slidesSkippedCount: swapResult.slidesSkipped ?? 0,
      },
    });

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
      slidesSkipped: swapResult.slidesSkipped ?? 0,
    });
  } catch (err) {
    console.error("[POST /api/public/[token]/rnt/upload] failed:", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
