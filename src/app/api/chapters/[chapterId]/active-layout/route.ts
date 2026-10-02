import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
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
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId } = await params;
    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = applyLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
    }

    const layout = await prisma.masterLayout.findUnique({ where: { id: parsed.data.masterLayoutId } });
    if (!layout) {
      return NextResponse.json({ error: "Layout not found" }, { status: 404 });
    }
    if (session.user.role !== "SUPER_ADMIN" && layout.chapterId && layout.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
