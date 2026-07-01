/**
 * GET /api/ppt/preview-pptx/[slideKey]?chapterId=...&page=N
 *
 * Returns a single-slide PPTX for client-side rendering via pptxviewjs.
 * Same data assembly as /preview-slide but skips LibreOffice — the browser
 * renders the PPTX directly on a canvas, making previews near-instant.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slideKey: string }> },
) {
  const { slideKey } = await params;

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
    customSlideDef = {
      template: slide.templateKey,
      label: slide.label,
      fields: [],
    };
    data = (slide.config ?? {}) as Record<string, unknown>;
  } else {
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

  let pptxRes: Response;
  try {
    pptxRes = await fetch(`${PPT_SERVICE_URL}/preview-pptx`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slideKey,
        data,
        ...(customSlideDef ? { customSlideDef } : {}),
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `ppt-service unreachable: ${msg}` }, { status: 502 });
  }

  if (!pptxRes.ok) {
    const body = await pptxRes.text();
    return NextResponse.json({ error: body }, { status: pptxRes.status });
  }

  const pptx = await pptxRes.arrayBuffer();
  return new NextResponse(pptx, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Cache-Control": "no-cache, no-store",
    },
  });
}
