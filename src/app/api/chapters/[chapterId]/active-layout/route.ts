import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { z } from "zod";

const applyLayoutSchema = z.object({
  masterLayoutId: z.string().min(1),
  // Default preserves the sole historical Apply action while making its
  // CUSTOM switch explicit for new callers. Save never invokes this route.
  activateCustom: z.literal(true).default(true),
});

type RouteParams = { params: Promise<{ chapterId: string }> };

// PATCH /api/chapters/[chapterId]/active-layout
// The ONLY write path for Chapter.activeMasterLayoutId / activeLayoutSnapshot /
// activeLayoutAppliedAt. Copies MasterLayout.document into the snapshot at
// the moment of the call — this IS the explicit "publish" action (Hard Rule
// #8). Never called automatically; only from the "Apply to all slides"
// button, including re-clicks after editing the same layout.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizePptChapterAction(session, chapterId, "ppt.edit");
    if (!authorization.ok) return pptAuthErrorResponse(authorization);

    const body = await request.json().catch(() => null);
    const parsed = applyLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
    }

    const layout = await prisma.masterLayout.findFirst({
      where: { id: parsed.data.masterLayoutId, chapterId, isArchived: false },
      select: { id: true, document: true },
    });
    if (!layout) {
      return NextResponse.json({ error: "Layout not found" }, { status: 404 });
    }

    const assetIds = collectDocumentAssetIds(layout.document as MasterLayoutDocument);
    if (assetIds.length > 0) {
      const assets = await prisma.layoutAsset.findMany({
        where: { chapterId, id: { in: assetIds } },
        select: { id: true },
      });
      if (assets.length !== assetIds.length) {
        return NextResponse.json({ error: "Layout not found" }, { status: 404 });
      }
    }

    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        activeMasterLayoutId: layout.id,
        activeLayoutSnapshot: layout.document as object,
        activeLayoutAppliedAt: new Date(),
        // This is deliberately the same database update as the snapshot, so
        // neither a stale preset nor a half-applied custom layout can persist.
        pptLayoutOption: "CUSTOM",
      },
    });

    return NextResponse.json({ chapter });
  } catch (err) {
    console.error("[PATCH /api/chapters/[chapterId]/active-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
