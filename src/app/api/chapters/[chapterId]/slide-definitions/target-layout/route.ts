import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const targetLayoutSchema = z.object({
  masterLayoutId: z.string().min(1),
  scope: z.enum(["ALL", "MEMBER_SLIDES", "STATIC_SLIDES", "CUSTOM"]),
  selectedSlideKeys: z.array(z.string()).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

function isExpectedLayoutRevision(expectedUpdatedAt: string | undefined, actual: Date): boolean {
  if (!expectedUpdatedAt) return false;
  return new Date(expectedUpdatedAt).getTime() === actual.getTime();
}

class TargetLayoutApplyError extends Error {
  constructor(readonly status: 404 | 409, message: string) {
    super(message);
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const validated = targetLayoutSchema.parse(body);

    const { masterLayoutId, scope, selectedSlideKeys = [] } = validated;

    // Verify layout exists and belongs to chapter
    const layout = await prisma.masterLayout.findFirst({
      where: { id: masterLayoutId, chapterId, isArchived: false },
    });

    if (!layout) {
      return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
    }

    if (!isExpectedLayoutRevision(validated.expectedUpdatedAt, layout.updatedAt)) {
      return NextResponse.json(
        { error: "Layout changed before it could be applied. Save or refresh, then apply again." },
        { status: 409 },
      );
    }

    await prisma.$transaction(async (tx) => {
      // Lock first, then re-read the exact row whose document becomes the
      // snapshot. A concurrent Save either waits or serializes out; it can
      // never publish a document the caller did not review.
      await tx.$queryRaw`
        SELECT 1 FROM "MasterLayout"
        WHERE "id" = ${masterLayoutId}
          AND "chapterId" = ${chapterId}
          AND "isArchived" = false
        FOR SHARE
      `;
      const lockedLayout = await tx.masterLayout.findFirst({
        where: { id: masterLayoutId, chapterId, isArchived: false },
      });
      if (!lockedLayout) {
        throw new TargetLayoutApplyError(404, "Master layout not found");
      }
      if (!isExpectedLayoutRevision(validated.expectedUpdatedAt, lockedLayout.updatedAt)) {
        throw new TargetLayoutApplyError(
          409,
          "Layout changed before it could be applied. Save or refresh, then apply again.",
        );
      }
      const document = lockedLayout.document as MasterLayoutDocument;
      const assetIds = collectDocumentAssetIds(document).filter((id) => !id.startsWith("_seed/"));
      if (assetIds.length > 0) {
        const assets = await tx.layoutAsset.findMany({
          where: { chapterId, id: { in: assetIds } },
          select: { id: true },
        });
        if (assets.length !== assetIds.length) {
          throw new TargetLayoutApplyError(404, "Master layout not found");
        }
      }
      if (scope === "CUSTOM" && selectedSlideKeys.length > 0) {
        const selectedCount = await tx.slideDefinition.count({
          where: { chapterId, slideKey: { in: selectedSlideKeys } },
        });
        if (selectedCount !== new Set(selectedSlideKeys).size) {
          throw new TargetLayoutApplyError(404, "Slide definition not found");
        }
      }
      if (scope === "ALL") {
        // Legacy/global scope remains a Chapter-level publication. Targeted
        // scope below is the only path that binds individual slides.
        await tx.chapter.update({
          where: { id: chapterId },
          data: {
            activeMasterLayoutId: masterLayoutId,
            activeLayoutSnapshot: document,
            activeLayoutAppliedAt: new Date(),
            pptLayoutOption: "CUSTOM",
          },
        });
      } else if (scope === "MEMBER_SLIDES") {
        // Snapshot at the exact apply boundary. A later draft save to this
        // MasterLayout cannot affect the already-applied member slides.
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: { not: "STATIC" },
          },
          data: { masterLayoutId, appliedLayoutSnapshot: document },
        });
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: "STATIC",
            masterLayoutId,
          },
          data: {
            masterLayoutId: null,
            appliedLayoutSnapshot: Prisma.DbNull,
          },
        });
      } else if (scope === "STATIC_SLIDES") {
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: "STATIC",
          },
          data: { masterLayoutId, appliedLayoutSnapshot: document },
        });
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: { not: "STATIC" },
            masterLayoutId,
          },
          data: {
            masterLayoutId: null,
            appliedLayoutSnapshot: Prisma.DbNull,
          },
        });
      } else if (scope === "CUSTOM") {
        if (selectedSlideKeys.length > 0) {
          await tx.slideDefinition.updateMany({
            where: {
              chapterId,
              slideKey: { in: selectedSlideKeys },
            },
            data: { masterLayoutId, appliedLayoutSnapshot: document },
          });
        }
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            masterLayoutId,
            slideKey: { notIn: selectedSlideKeys },
          },
          data: {
            masterLayoutId: null,
            appliedLayoutSnapshot: Prisma.DbNull,
          },
        });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    if (error instanceof TargetLayoutApplyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error setting target layout:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
