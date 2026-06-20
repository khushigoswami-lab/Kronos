/**
 * GET /api/ppt/preview-slide/[slideKey]?chapterId=...
 *
 * Assembles slide data and proxies to ppt-service /preview-slide which
 * builds a 1-slide PPTX and converts it to PNG via LibreOffice headless.
 * Returns the PNG image directly.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

export const runtime = "nodejs";
// LibreOffice cold-start can take ~15 s; warm runs are ~5 s.
export const maxDuration = 120;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slideKey: string }> },
) {
  const { slideKey } = await params;

  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const chapterIdParam = searchParams.get("chapterId");
  const pageParam = searchParams.get("page");
  const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;

  let chapterId: string;
  if (chapterIdParam) {
    chapterId = chapterIdParam;
  } else {
    const chapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: { id: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "No active chapter" }, { status: 404 });
    }
    chapterId = chapter.id;
  }

  const slide = await prisma.slideDefinition.findFirst({
    where: { chapterId, slideKey },
    select: {
      slideKey: true,
      slideType: true,
      isCustom: true,
      templateKey: true,
      label: true,
      config: true,
    },
  });

  if (!slide) {
    return NextResponse.json({ error: "Slide not found" }, { status: 404 });
  }

  let data: Record<string, unknown> = {};
  let customSlideDef: { template: string; label: string; fields: unknown[] } | null = null;

  if (slide.isCustom && slide.templateKey) {
    // User-created custom slides: data lives entirely in config.
    customSlideDef = {
      template: slide.templateKey,
      label: slide.label,
      fields: [],
    };
    data = (slide.config ?? {}) as Record<string, unknown>;
  } else {
    // System / designation / data-driven / rules-based slides.
    try {
      const mdRes = await fetch(`${PPT_SERVICE_URL}/meeting-data`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (mdRes.ok) {
        const meetingData = (await mdRes.json()) as { slides?: Record<string, unknown> };
        const meetingDataKey = page > 1 ? `${slideKey}__${page}` : slideKey;
        const slideEntry = meetingData?.slides?.[meetingDataKey];
        if (slideEntry && typeof slideEntry === "object") {
          data = slideEntry as Record<string, unknown>;
        }
      }
    } catch {
      // Non-fatal: render template with empty data
    }
    if (
      Object.keys(data).length === 0 &&
      slide.config &&
      typeof slide.config === "object" &&
      !Array.isArray(slide.config) &&
      Object.keys(slide.config).length > 0
    ) {
      data = slide.config as Record<string, unknown>;
    }
  }

  let previewRes: Response;
  try {
    previewRes = await fetch(`${PPT_SERVICE_URL}/preview-slide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slideKey,
        data,
        ...(customSlideDef ? { customSlideDef } : {}),
      }),
      signal: AbortSignal.timeout(130_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `ppt-service unreachable: ${msg}` }, { status: 502 });
  }

  if (!previewRes.ok) {
    const body = await previewRes.text();
    return NextResponse.json({ error: body }, { status: previewRes.status });
  }

  const png = await previewRes.arrayBuffer();
  return new NextResponse(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
    },
  });
}
