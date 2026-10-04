import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import { hasManagedLayoutMetadata } from "@/lib/ppt/managed-layout-publication";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { z } from "zod";

const applyLayoutSchema = z.object({
  masterLayoutId: z.string().min(1),
  // The editor sends the revision returned by its completed save. This
  // prevents an older tab from publishing a document it did not review.
  expectedUpdatedAt: z.string().datetime().optional(),
  // Default preserves the sole historical Apply action while making its
  // CUSTOM switch explicit for new callers. Save never invokes this route.
  activateCustom: z.literal(true).default(true),
});

type RouteParams = { params: Promise<{ chapterId: string }> };

class ActiveLayoutApplyError extends Error {
  constructor(readonly status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

const managedLayoutApplyError =
  "Managed layouts apply only to compatible slides. Choose compatible slides in Slide Manager.";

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
      select: { id: true, document: true, updatedAt: true },
    });
    if (!layout) {
      return NextResponse.json({ error: "Layout not found" }, { status: 404 });
    }

    const expectedUpdatedAt = parsed.data.expectedUpdatedAt;
    if (!expectedUpdatedAt || new Date(expectedUpdatedAt).getTime() !== layout.updatedAt.getTime()) {
      return NextResponse.json(
        { error: "Layout changed before it could be applied. Save or refresh, then apply again." },
        { status: 409 },
      );
    }
    if (hasManagedLayoutMetadata(layout.document)) {
      return NextResponse.json({ error: managedLayoutApplyError }, { status: 400 });
    }

    const chapter = await prisma.$transaction(async (tx) => {
      // The final revision/doc check is protected by a row lock. The early
      // lookup above provides a fast response; only this locked row can be
      // copied into the published Chapter snapshot.
      await tx.$queryRaw`
        SELECT 1 FROM "MasterLayout"
        WHERE "id" = ${parsed.data.masterLayoutId}
          AND "chapterId" = ${chapterId}
          AND "isArchived" = false
        FOR SHARE
      `;
      const lockedLayout = await tx.masterLayout.findFirst({
        where: { id: parsed.data.masterLayoutId, chapterId, isArchived: false },
        select: { id: true, document: true, updatedAt: true },
      });
      if (!lockedLayout) throw new ActiveLayoutApplyError(404, "Layout not found");
      if (new Date(expectedUpdatedAt).getTime() !== lockedLayout.updatedAt.getTime()) {
        throw new ActiveLayoutApplyError(
          409,
          "Layout changed before it could be applied. Save or refresh, then apply again.",
        );
      }
      if (hasManagedLayoutMetadata(lockedLayout.document)) {
        throw new ActiveLayoutApplyError(400, managedLayoutApplyError);
      }

      const assetIds = collectDocumentAssetIds(lockedLayout.document as MasterLayoutDocument);
      if (assetIds.length > 0) {
        const assets = await tx.layoutAsset.findMany({
          where: { chapterId, id: { in: assetIds } },
          select: { id: true },
        });
        if (assets.length !== assetIds.length) {
          throw new ActiveLayoutApplyError(404, "Layout not found");
        }
      }

      return tx.chapter.update({
        where: { id: chapterId },
        data: {
          activeMasterLayoutId: lockedLayout.id,
          activeLayoutSnapshot: lockedLayout.document as object,
          activeLayoutAppliedAt: new Date(),
          // This is deliberately the same database update as the snapshot, so
          // neither a stale preset nor a half-applied custom layout can persist.
          pptLayoutOption: "CUSTOM",
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({ chapter });
  } catch (err) {
    if (err instanceof ActiveLayoutApplyError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH /api/chapters/[chapterId]/active-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
