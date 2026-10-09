import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { collectDocumentAssetIds } from "@/lib/ppt/collect-document-asset-ids";
import { normalizeLogos } from "@/lib/ppt/chapter-theme-elements";
import {
  hasManagedLayoutMetadata,
  ManagedLayoutPublicationError,
  parseManagedLayoutDocument,
  planManagedLayoutPublication,
  validateManagedLayoutGeometry,
} from "@/lib/ppt/managed-layout-publication";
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
  constructor(readonly status: 400 | 404 | 409, message: string) {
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

    if (scope === "CUSTOM" && (
      selectedSlideKeys.length === 0
      || new Set(selectedSlideKeys).size !== selectedSlideKeys.length
    )) {
      return NextResponse.json(
        { error: "Select one or more unique slides before applying a custom layout." },
        { status: 400 },
      );
    }

    if (!isExpectedLayoutRevision(validated.expectedUpdatedAt, layout.updatedAt)) {
      return NextResponse.json(
        { error: "Layout changed before it could be applied. Save or refresh, then apply again." },
        { status: 409 },
      );
    }

    const publication = await prisma.$transaction(async (tx) => {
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

      if (hasManagedLayoutMetadata(lockedLayout.document)) {
        let managedDocument;
        try {
          managedDocument = parseManagedLayoutDocument(lockedLayout.document);
        } catch (error) {
          if (error instanceof ManagedLayoutPublicationError) {
            throw new TargetLayoutApplyError(error.status, error.message);
          }
          throw error;
        }
        if (!managedDocument) {
          throw new TargetLayoutApplyError(400, "Managed layout document is invalid.");
        }

        // Managed catalog documents are intentionally not Chapter defaults.
        // A chrome-free document suppresses all ChapterTheme output in the
        // renderer, so hidden theme references must neither be read nor make
        // this document fail publication.
        const theme = managedDocument.meta?.managedLayout?.chromeMode === "none"
          ? null
          : await (async () => {
              await tx.$queryRaw`
                SELECT 1 FROM "ChapterTheme"
                WHERE "chapterId" = ${chapterId}
                FOR SHARE
              `;
              return tx.chapterTheme.findUnique({ where: { chapterId } });
            })();
        const logos = theme ? normalizeLogos(theme) : [];
        if (logos.some((logo) => typeof logo.assetId !== "string" || logo.assetId.length === 0)) {
          throw new TargetLayoutApplyError(400, "Chapter branding contains an invalid logo asset.");
        }
        const documentAssetIds = collectDocumentAssetIds(managedDocument)
          .filter((id) => !id.startsWith("_seed/"));
        const themeAssetIds = theme
          ? [
              ...logos.map((logo) => logo.assetId),
              theme.headerAssetId,
              theme.footerAssetId,
              theme.bgAssetId,
            ].filter((assetId): assetId is string => Boolean(assetId))
          : [];
        const requiredAssetIds = [...new Set([...documentAssetIds, ...themeAssetIds])];
        const assets = requiredAssetIds.length > 0
          ? await tx.layoutAsset.findMany({
              where: { chapterId, id: { in: requiredAssetIds } },
              select: { id: true, width: true, height: true },
            })
          : [];
        if (assets.length !== requiredAssetIds.length) {
          // Do not disclose whether the missing reference belongs elsewhere.
          throw new TargetLayoutApplyError(404, "Master layout not found");
        }

        const themeGeometry = theme
          ? {
              headerEnabled: theme.headerEnabled,
              headerHeightIn: theme.headerHeightIn,
              headerAssetId: theme.headerAssetId,
              headerText: theme.headerText,
              headerTextXIn: theme.headerTextXIn,
              headerTextYIn: theme.headerTextYIn,
              footerEnabled: theme.footerEnabled,
              footerHeightIn: theme.footerHeightIn,
              footerAssetId: theme.footerAssetId,
              footerText: theme.footerText,
              footerTextXIn: theme.footerTextXIn,
              footerTextYIn: theme.footerTextYIn,
              timerEnabled: theme.timerEnabled,
              timerXIn: theme.timerXIn,
              timerYIn: theme.timerYIn,
              timerSizeIn: theme.timerSizeIn,
              logos,
              assetDimensions: Object.fromEntries(
                assets.map((asset) => [asset.id, { width: asset.width, height: asset.height }]),
              ),
            }
          : undefined;
        try {
          validateManagedLayoutGeometry(managedDocument, themeGeometry);
        } catch (error) {
          if (error instanceof ManagedLayoutPublicationError) {
            throw new TargetLayoutApplyError(error.status, error.message);
          }
          throw error;
        }

        const [slides, roleMappings] = await Promise.all([
          tx.slideDefinition.findMany({
            where: { chapterId, isArchived: false },
            select: { slideKey: true, slideType: true, templateKey: true },
          }),
          tx.roleSlideMapping.findMany({
            where: { chapterId },
            select: { slideId: true, templateKey: true },
          }),
        ]);
        let plan;
        try {
          plan = planManagedLayoutPublication({
            document: managedDocument,
            scope,
            selectedSlideKeys,
            slides,
            roleMappings,
            theme: themeGeometry,
          });
        } catch (error) {
          if (error instanceof ManagedLayoutPublicationError) {
            throw new TargetLayoutApplyError(error.status, error.message);
          }
          throw error;
        }
        if (!plan) {
          throw new TargetLayoutApplyError(400, "Managed layout document is invalid.");
        }
        const applied = await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            copyOfSlideId: null,
            isArchived: false,
            slideKey: { in: plan.slideKeys },
          },
          // Persist the selected base, never a geometry-fitted or merged
          // chapter-chrome document. Runtime resolution composes chrome.
          data: { masterLayoutId, appliedLayoutSnapshot: plan.snapshot },
        });
        return { managed: true as const, applied: applied.count };
      }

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
            copyOfSlideId: null,
            slideType: { not: "STATIC" },
          },
          data: { masterLayoutId, appliedLayoutSnapshot: document },
        });
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            copyOfSlideId: null,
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
            copyOfSlideId: null,
            slideType: "STATIC",
          },
          data: { masterLayoutId, appliedLayoutSnapshot: document },
        });
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            copyOfSlideId: null,
            slideType: { not: "STATIC" },
            masterLayoutId,
          },
          data: {
            masterLayoutId: null,
            appliedLayoutSnapshot: Prisma.DbNull,
          },
        });
      } else if (scope === "CUSTOM") {
        // A custom selection is additive: applying an existing layout to one
        // slide must never detach other slides that already use that layout.
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            copyOfSlideId: null,
            slideKey: { in: selectedSlideKeys },
          },
          data: { masterLayoutId, appliedLayoutSnapshot: document },
        });
      }
      return { managed: false as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json(publication.managed
      ? { success: true, applied: publication.applied }
      : { success: true });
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
