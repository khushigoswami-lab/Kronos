import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const createRoleSchema = z.object({
  name: z.string().min(1).max(100),
  allowMultiple: z.boolean(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "TENURE"]),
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

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const roles = await prisma.roleDefinition.findMany({
      where: { chapterId, isActive: true },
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

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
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

    const role = await prisma.roleDefinition.create({
      data: {
        chapterId,
        name: parsed.name,
        slug,
        allowMultiple: parsed.allowMultiple,
        frequency: parsed.frequency,
        displayOrder,
      },
    });

    return NextResponse.json({ data: role }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error creating role definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
