import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createChapterSchema, chapterQuerySchema } from "@/lib/validations/chapter";
import { memberBandUpperBound } from "@/lib/validations/member-bands";
import { slugify } from "@/lib/utils";
import { Prisma } from "@prisma/client";
import { seedDefaultRoles, seedDefaultSlides } from "@/lib/seedRoleDefaults";
import { seedActiveModuleSubscriptions } from "@/lib/seed-active-modules";

// GET /api/chapters - List all chapters (super_admin only)
export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = chapterQuerySchema.parse({
      status: searchParams.get("status") || undefined,
      search: searchParams.get("search") || undefined,
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 20,
    });

    const where: Record<string, unknown> = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { slug: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [chapters, total] = await Promise.all([
      prisma.chapter.findMany({
        where,
        include: {
          _count: {
            select: {
              members: true,
              users: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.chapter.count({ where }),
    ]);

    return NextResponse.json({
      data: chapters,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    console.error("Error fetching chapters:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/chapters - Create chapter (super_admin only)
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const data = createChapterSchema.parse(body);

    // Generate slug from name
    let slug = slugify(data.name);

    // Check if slug exists and make unique if needed
    const existingChapter = await prisma.chapter.findUnique({
      where: { slug },
    });

    if (existingChapter) {
      // Append random suffix to make unique
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const seatCeiling = memberBandUpperBound(data.memberBandId);

    const chapter = await prisma.$transaction(async (tx) => {
      const created = await tx.chapter.create({
        data: {
          name: data.name,
          slug,
          membershipFee: data.membershipFee,
          currency: data.currency,
          timezone: data.timezone,
          meetingDay: data.meetingDay,
          seatCeiling,
          settings: (data.settings || {}) as Prisma.InputJsonValue,
        },
        include: {
          _count: {
            select: {
              members: true,
              users: true,
            },
          },
        },
      });

      await seedDefaultRoles(tx, created.id);
      await seedDefaultSlides(tx, created.id);
      await seedActiveModuleSubscriptions(tx, created.id);

      return created;
    });

    return NextResponse.json({ data: chapter }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error creating chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
