import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { SLIDE_SPEC_MAP, type SlideType } from "@/lib/ppt-slides";
import { canRoleLinkToSlide } from "@/lib/ppt/designation-slide-validation";

interface RouteParams {
  params: Promise<{ chapterId: string; roleId: string }>;
}

class HttpError extends Error {
  constructor(
    public status: number,
    public body: Record<string, unknown>
  ) {
    super(JSON.stringify(body));
  }
}

const mappingSchema = z.object({
  mappings: z.array(
    z.object({
      slideId: z.string().min(1),
      displayOrder: z.number().int().min(0).default(0),
      displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "BLANK"]).default("COMPANY_INFO"),
      // Per-mapping template override. Null / omitted = use SLIDE_SPEC_MAP
      // catalog value in the generator (e.g. "multi_person" for
      // slide_11_leadership_team). Set to "single_person" / "multi_person"
      // etc. to override per role-slide mapping.
      templateKey: z.string().min(1).nullable().optional(),
    })
  ),
});

// GET /api/chapters/:chapterId/role-definitions/:roleId/slide-mappings
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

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

    // Verify role belongs to this chapter
    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });
    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const mappings = await prisma.roleSlideMapping.findMany({
      where: { roleDefinitionId: roleId },
      orderBy: { displayOrder: "asc" },
    });

    return NextResponse.json({ data: mappings });
  } catch (error) {
    console.error("Error fetching slide mappings:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT /api/chapters/:chapterId/role-definitions/:roleId/slide-mappings
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, roleId } = await params;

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

    // Verify role belongs to this chapter
    const role = await prisma.roleDefinition.findFirst({
      where: { id: roleId, chapterId },
    });
    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = mappingSchema.parse(body);

    // R11 / M34 — capture the editing admin for every replicated mapping
    // row so /slide-manager DESIGNATION badges reflect the latest mapper.
    const actor = await getSessionUser();

    // R12-followup: custom DESIGNATION slides created via /slide-manager
    // aren't in SLIDE_CATALOG, so SLIDE_SPEC_MAP returns undefined and the
    // legacy validation rejected the link with "got unknown". Fetch the
    // chapter's SlideDefinition rows once up-front and trust the persisted
    // `slideType` instead — covers system-seeded + admin-added rows alike.
    const chapterSlideRows =
      (await prisma.slideDefinition.findMany({
        where: { chapterId, slideKey: { in: parsed.mappings.map((m) => m.slideId) } },
        select: { slideKey: true, slideType: true },
      })) ?? [];
    const chapterSlideTypes = new Map<string, SlideType>(
      chapterSlideRows.map((s) => [s.slideKey, s.slideType as SlideType]),
    );

    await prisma.$transaction(async (tx) => {
      // Enforce: (1) only DESIGNATION slides may be linked to roles,
      //         (2) each slide can be linked to at most one role (exclusivity).
      for (const m of parsed.mappings) {
        // Prefer the chapter's persisted slideType; fall back to the static
        // catalog so legacy callers passing slide_ids that exist only in
        // SLIDE_CATALOG still validate cleanly.
        const slideType: SlideType | undefined =
          chapterSlideTypes.get(m.slideId) ?? SLIDE_SPEC_MAP.get(m.slideId)?.type;

        const v = canRoleLinkToSlide({ slideType });
        if (!v.ok) {
          throw new HttpError(400, {
            error: v.reason,
            slideId: m.slideId,
          });
        }

        // Scoped to this chapter — slideId is only unique per (chapterId, slideId),
        // not globally, since the same catalog slideId is reused by every chapter.
        const owner = await tx.roleSlideMapping.findFirst({
          where: { slideId: m.slideId, chapterId },
        });
        if (owner && owner.roleDefinitionId !== roleId) {
          const ownerRole = await tx.roleDefinition.findUnique({
            where: { id: owner.roleDefinitionId },
            select: { id: true, name: true },
          });
          throw new HttpError(409, {
            error: "conflict",
            conflictSlide: m.slideId,
            owningRole: ownerRole,
          });
        }
      }

      await tx.roleSlideMapping.deleteMany({
        where: { roleDefinitionId: roleId },
      });

      if (parsed.mappings.length > 0) {
        await tx.roleSlideMapping.createMany({
          data: parsed.mappings.map((m) => ({
            roleDefinitionId: roleId,
            chapterId,
            slideId: m.slideId,
            displayOrder: m.displayOrder,
            displayMode: m.displayMode,
            templateKey: m.templateKey ?? null,
            updatedBy: actor?.id ?? null,
          })),
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json(error.body, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }
    console.error("Error saving slide mappings:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
