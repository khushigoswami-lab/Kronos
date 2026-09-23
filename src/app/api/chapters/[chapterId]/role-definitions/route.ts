import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const createRoleSchema = z.object({
  name: z.string().min(1).max(100),
  allowMultiple: z.boolean(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]),
  maxPerSlide: z.number().int().min(1).max(50).optional(),
  maxSlidePages: z.number().int().min(1).max(20).nullable().optional(),
  displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "BLANK"]).optional(),
});

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// GET /api/chapters/:chapterId/role-definitions
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const roles = await prisma.roleDefinition.findMany({
      where: includeInactive ? { chapterId } : { chapterId, isActive: true },
      include: {
        _count: { select: { designations: true } },
        designations: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 },
        slideMappings: { orderBy: { displayOrder: "asc" } },
      },
      orderBy: { displayOrder: "asc" },
    });

    const rolesWithMeta = roles.map((role) => {
      const { _count, designations, ...rest } = role;
      return {
        ...rest,
        assigneeCount: _count.designations,
        lastUpdated: designations[0]?.updatedAt ?? null,
        slideMappings: role.slideMappings,
      };
    });

    return NextResponse.json({ data: rolesWithMeta });
  } catch (error) {
    console.error("Error fetching role definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/role-definitions
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = createRoleSchema.parse(body);

    const slug = slugify(parsed.name);

    // Get the current max displayOrder for this chapter
    const maxOrder = await prisma.roleDefinition.aggregate({
      where: { chapterId },
      _max: { displayOrder: true },
    });

    const displayOrder = (maxOrder._max.displayOrder ?? -1) + 1;

    // Resolve the final maxPerSlide for the new role.
    // Priority: explicit request body > chapter.settings.maxPerSlide > schema default (8).
    // We only pass maxPerSlide to Prisma if we have a concrete value; otherwise we let
    // the schema default apply by omitting the field entirely.
    let resolvedMaxPerSlide: number | undefined = parsed.maxPerSlide;
    if (resolvedMaxPerSlide === undefined) {
      const chapter = await prisma.chapter.findUnique({
        where: { id: chapterId },
        select: { settings: true },
      });
      const settings = (chapter?.settings ?? {}) as Record<string, unknown>;
      if (typeof settings.maxPerSlide === "number") {
        resolvedMaxPerSlide = settings.maxPerSlide;
      }
    }

    // R11 / M34 — stamp the creating admin on the new role.
    const actor = await getSessionUser();

    const role = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: parsed.name,
        slug,
        allowMultiple: parsed.allowMultiple,
        frequency: parsed.frequency,
        displayOrder,
        ...(resolvedMaxPerSlide !== undefined ? { maxPerSlide: resolvedMaxPerSlide } : {}),
        ...(parsed.maxSlidePages !== undefined ? { maxSlidePages: parsed.maxSlidePages } : {}),
        ...(parsed.displayMode !== undefined ? { displayMode: parsed.displayMode } : {}),
        updatedBy: actor?.id ?? null,
      },
    });

    return NextResponse.json({ data: role }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "A role with this name already exists in this chapter" },
        { status: 409 },
      );
    }
    console.error("Error creating role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
