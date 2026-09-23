import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import {
  collectAssetPaths,
  deleteAssetFiles,
  diffAssetPaths,
  filterUnreferencedPaths,
} from "@/lib/slide-content-assets";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

const SLIDE_TYPES = ["STATIC", "DATA_DRIVEN", "DESIGNATION", "RULES_BASED"] as const;

const updateSlideSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  slideType: z.enum(SLIDE_TYPES).optional(),
  section: z.string().min(1).max(100).optional(),
  templateKey: z.string().min(1).max(100).optional(),
  isEnabled: z.boolean().optional(),
  config: z.any().optional(),
  masterLayoutId: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
});

// GET /api/chapters/:chapterId/slide-definitions/:slideId
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const slide = await prisma.slideDefinition.findUnique({ where: { id: slideId } });

    if (!slide || slide.chapterId !== chapterId) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    return NextResponse.json({ data: slide });
  } catch (error) {
    console.error("Error fetching slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/slide-definitions/:slideId
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.slideDefinition.findUnique({ where: { id: slideId } });
    if (!existing || existing.chapterId !== chapterId) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    const body = await request.json();
    const validated = updateSlideSchema.parse(body);

    const oldConfig = existing.config;

    // R11 / M34 — record who made the edit. Falls back to null when the
    // mutation is reached without a session (defensive; this route is
    // session-gated above, so in practice actor is non-null here).
    const actor = await getSessionUser();

    const slide = await prisma.slideDefinition.update({
      where: { id: slideId },
      data: { ...validated, updatedBy: actor?.id ?? null },
    });

    // Fire-and-forget: delete any asset files that were replaced or removed
    // by this update. Awaiting would penalize the response for filesystem I/O
    // that's purely cleanup; logging is enough for debugging if it fails.
    //
    // Round 5 N2 (Fix D): defense-in-depth refcount before unlink. New clones
    // get their own asset directory (Fix B), but old clones created before
    // that change may still share asset paths with the source. We refuse to
    // unlink any path another SlideDefinition's config still references.
    const nextConfig =
      validated.config !== undefined ? validated.config : oldConfig;
    const orphans = diffAssetPaths(oldConfig, nextConfig);
    if (orphans.length > 0) {
      const siblings = await prisma.slideDefinition.findMany({
        where: { chapterId, id: { not: slideId } },
        select: { config: true },
      });
      const safeToUnlink = filterUnreferencedPaths(
        orphans,
        siblings.map((s) => s.config),
      );
      if (safeToUnlink.length > 0) {
        void deleteAssetFiles(safeToUnlink)
          .then((result) => {
            if (result.failed.length > 0) {
              console.error("Slide content cleanup had failures (PUT):", result.failed);
            }
          })
          .catch((err) => console.error("Slide content cleanup threw (PUT):", err));
      }
    }

    return NextResponse.json({ data: slide });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/slide-definitions/:slideId — only custom slides
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, slideId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.slideDefinition.findUnique({ where: { id: slideId } });
    if (!existing || existing.chapterId !== chapterId) {
      return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    }

    if (!existing.isCustom) {
      const actor = await getSessionUser();
      const archived = await prisma.slideDefinition.update({
        where: { id: slideId },
        data: { isArchived: true, isEnabled: false, updatedBy: actor?.id ?? null },
      });
      return NextResponse.json({ data: archived, archived: true });
    }

    // Delete asset files BEFORE the row goes away. Awaited (unlike PUT) so
    // that if cleanup fails we don't lose the row reference to the orphans.
    // If the Prisma delete below then fails, the user can retry — the file
    // cleanup is idempotent (ENOENT is treated as already-cleaned).
    //
    // Round 5 N2 (Fix D): refcount before unlink. Old clones (created before
    // Fix B) may still share asset paths with this slide; skip any path
    // another SlideDefinition's config still references.
    const assetPaths = collectAssetPaths(existing.config);
    if (assetPaths.length > 0) {
      const siblings = await prisma.slideDefinition.findMany({
        where: { chapterId, id: { not: slideId } },
        select: { config: true },
      });
      const safeToUnlink = filterUnreferencedPaths(
        assetPaths,
        siblings.map((s) => s.config),
      );
      if (safeToUnlink.length > 0) {
        const result = await deleteAssetFiles(safeToUnlink);
        if (result.failed.length > 0) {
          console.error(
            "Slide content cleanup had failures during delete:",
            result.failed
          );
        }
      }
    }

    // R11 M33: cascade DELETE the RoleSlideMapping rows whose `slideId` field
    // points at this slide's slideKey. RoleSlideMapping.slideId stores
    // slideKey strings (NOT a Prisma FK to SlideDefinition.id — see
    // schema.prisma + generators/designation.ts), so the database does not
    // cascade them automatically. Without this cleanup, every clone-then-
    // delete leaves orphan mappings that pollute /numbering and /slide-health
    // queries (the R10 verification report flagged this).
    //
    // Order matters: mappings deleted FIRST, then the SlideDefinition row.
    // If the second delete fails after the first succeeds, the user can
    // retry — orphan mappings without a backing slide are still preferable
    // to mappings clinging to a deleted slide row.
    await prisma.roleSlideMapping.deleteMany({
      where: { slideId: existing.slideKey },
    });

    await prisma.slideDefinition.delete({ where: { id: slideId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
