import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createMemberSchema, memberQuerySchema } from "@/lib/validations/member";
import { getThirtyDaysAgo } from "@/lib/members/archive";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/members - List members
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const query = memberQuerySchema.parse({
      status: searchParams.get("status") || undefined,
      search: searchParams.get("search") || undefined,
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 20,
    });

    const now = new Date();
    const thirtyDaysAgo = getThirtyDaysAgo(now);
    const conditions: Record<string, unknown>[] = [{ chapterId }];

    if (!query.status || query.status === "ACTIVE") {
      // SC1: inactive and archived members are hidden from lists by default
      conditions.push({ status: "ACTIVE", isArchived: false });
    } else if (query.status === "RECENTLY_REMOVED") {
      // SC1: "Recently removed" for 30 days
      conditions.push({
        status: "INACTIVE",
        isArchived: false,
        droppedAt: { gte: thirtyDaysAgo },
      });
    } else if (query.status === "ARCHIVED") {
      // SC2: archived after 30 days (waiting members never archived)
      conditions.push({
        OR: [
          { isArchived: true },
          { status: "INACTIVE", droppedAt: { lt: thirtyDaysAgo }, waitingForBni: false },
        ],
      });
    } else if (query.status === "INACTIVE") {
      conditions.push({ status: "INACTIVE", isArchived: false });
    } else if (query.status === "ON_LEAVE") {
      conditions.push({ status: "ON_LEAVE", isArchived: false });
    } else if (query.status === "ALL") {
      conditions.push({ isArchived: false });
    }

    if (query.search) {
      conditions.push({
        OR: [
          { firstName: { contains: query.search, mode: "insensitive" } },
          { lastName: { contains: query.search, mode: "insensitive" } },
          { email: { contains: query.search, mode: "insensitive" } },
          { company: { contains: query.search, mode: "insensitive" } },
        ],
      });
    }

    const where = conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [members, total] = await Promise.all([
      prisma.member.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.member.count({ where }),
    ]);

    return NextResponse.json({
      data: members,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }
    console.error("Error fetching members:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/chapters/:chapterId/members - Add member
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = createMemberSchema.parse(body);

    // Check if email already exists in this chapter
    const existingMember = await prisma.member.findUnique({
      where: {
        chapterId_email: {
          chapterId,
          email: data.email,
        },
      },
    });

    if (existingMember) {
      return NextResponse.json(
        { error: "A member with this email already exists in this chapter" },
        { status: 400 }
      );
    }

    const member = await prisma.member.create({
      data: {
        chapterId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        company: data.company,
        category: data.category,
        joinDate: data.joinDate,
        bniConnectId: data.bniConnectId,
        waitingForBni: true,
      },
    });

    return NextResponse.json({ data: member }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error creating member:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
