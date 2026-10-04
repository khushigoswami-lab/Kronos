import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveChapterContext } from "../../../master-layout/_chapter";
import { resolveAssetPathsDeep } from "@/lib/ppt/bundle";
import { buildBundleResponse } from "@/lib/ppt/bundle";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/presentations/[id]/export — Export presentation to .pptx
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const presentation = await prisma.presentation.findFirst({
      where: { id, chapterId: ctx.chapterId },
      include: {
        slides: {
          orderBy: { displayOrder: "asc" },
          include: {
            masterLayout: {
              select: { document: true },
            },
          },
        },
      },
    });

    if (!presentation || presentation.slides.length === 0) {
      return NextResponse.json({ error: "Presentation or slides not found" }, { status: 404 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: ctx.chapterId },
      select: { activeLayoutSnapshot: true, activeMasterLayoutId: true },
    });
    let defaultDoc = (chapter?.activeLayoutSnapshot as any) ?? null;
    if (!defaultDoc && chapter?.activeMasterLayoutId) {
      const activeMaster = await prisma.masterLayout.findUnique({
        where: { id: chapter.activeMasterLayoutId },
        select: { document: true },
      });
      defaultDoc = (activeMaster?.document as any) ?? null;
    }

    // Build payload for Python ppt-service
    const slidesPayload = presentation.slides.map((s) => ({
      id: s.id,
      title: s.title,
      background: s.background,
      elements: s.elements,
      // Presentation slides retain the document that was applied when their
      // master was selected. An editable MasterLayout save is a draft until a
      // later explicit apply/update captures a new snapshot.
      masterLayoutDocument: s.appliedLayoutSnapshot ?? s.masterLayout?.document ?? defaultDoc,
    }));

    const rawPayload = {
      name: presentation.name,
      slides: slidesPayload,
    };

    const resolvedPayload = resolveAssetPathsDeep(rawPayload);

    const genRes = await fetch(`${PPT_SERVICE_URL}/generate-presentation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(resolvedPayload),
    });

    const genData = (await genRes.json()) as { filename?: string; error?: string };
    if (genData.error || !genData.filename) {
      return NextResponse.json(
        { error: genData.error || "Failed to generate PPTX presentation" },
        { status: 500 }
      );
    }

    const mainRes = await fetch(`${PPT_SERVICE_URL}/static/downloads/${genData.filename}`);
    if (!mainRes.ok) {
      return NextResponse.json(
        { error: `Failed to download generated presentation (${mainRes.status})` },
        { status: 502 }
      );
    }

    const mainBuf = Buffer.from(await mainRes.arrayBuffer());
    const safeFilename = `${presentation.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.pptx`;

    return buildBundleResponse(safeFilename, mainBuf, {});
  } catch (err) {
    console.error("[POST /api/presentations/[id]/export] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
