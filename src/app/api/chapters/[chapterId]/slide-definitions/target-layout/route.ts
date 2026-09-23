import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const targetLayoutSchema = z.object({
  masterLayoutId: z.string().min(1),
  scope: z.enum(["ALL", "MEMBER_SLIDES", "STATIC_SLIDES", "CUSTOM"]),
  selectedSlideKeys: z.array(z.string()).optional(),
});

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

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

    const body = await request.json();
    const validated = targetLayoutSchema.parse(body);

    const { masterLayoutId, scope, selectedSlideKeys = [] } = validated;

    // Verify layout exists and belongs to chapter
    const layout = await prisma.masterLayout.findUnique({
      where: { id: masterLayoutId },
    });

    if (!layout || layout.chapterId !== chapterId) {
      return NextResponse.json({ error: "Master layout not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      if (scope === "ALL") {
        // Set as chapter's default active layout
        await tx.chapter.update({
          where: { id: chapterId },
          data: {
            activeMasterLayoutId: masterLayoutId,
            activeLayoutSnapshot: layout.document as object,
          },
        });
        // Clear per-slide overrides that point to this layout (so they inherit cleanly)
        await tx.slideDefinition.updateMany({
          where: { chapterId, masterLayoutId },
          data: { masterLayoutId: null },
        });
      } else if (scope === "MEMBER_SLIDES") {
        // Assign to member slides (non-STATIC slides)
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: { not: "STATIC" },
          },
          data: { masterLayoutId },
        });
        // Remove override from static slides if they were set to this layout
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: "STATIC",
            masterLayoutId,
          },
          data: { masterLayoutId: null },
        });
      } else if (scope === "STATIC_SLIDES") {
        // Assign to static slides
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: "STATIC",
          },
          data: { masterLayoutId },
        });
        // Remove override from member slides if they were set to this layout
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            slideType: { not: "STATIC" },
            masterLayoutId,
          },
          data: { masterLayoutId: null },
        });
      } else if (scope === "CUSTOM") {
        // Assign to specifically selected slide keys
        if (selectedSlideKeys.length > 0) {
          await tx.slideDefinition.updateMany({
            where: {
              chapterId,
              slideKey: { in: selectedSlideKeys },
            },
            data: { masterLayoutId },
          });
        }
        // Unassign from slides NOT in selectedSlideKeys that currently carry this layout
        await tx.slideDefinition.updateMany({
          where: {
            chapterId,
            masterLayoutId,
            slideKey: { notIn: selectedSlideKeys },
          },
          data: { masterLayoutId: null },
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error setting target layout:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
