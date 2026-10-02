import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

const analyticsFiltersSchema = z.object({
  chapterStatus: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  userStatus: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
  userRole: z.enum(["SUPER_ADMIN", "CHAPTER_ADMIN", "LT_MEMBER"]).optional(),
});

function groupedCount<T extends { _count: { _all: number } }>(
  rows: T[],
  field: keyof T,
  value: unknown,
) {
  return rows.find((row) => row[field] === value)?._count._all ?? 0;
}

export async function GET(request: NextRequest) {
  const authorization = await authorizePlatformAction(await auth(), "analytics.read");
  if (!authorization.ok) return authorization.response;

  const parsedFilters = analyticsFiltersSchema.safeParse({
    chapterStatus: request.nextUrl.searchParams.get("chapterStatus") || undefined,
    userStatus: request.nextUrl.searchParams.get("userStatus") || undefined,
    userRole: request.nextUrl.searchParams.get("userRole") || undefined,
  });
  if (!parsedFilters.success) {
    return NextResponse.json({ error: "Invalid analytics filters" }, { status: 400 });
  }

  const { chapterStatus, userStatus, userRole } = parsedFilters.data;
  const chapterWhere: Prisma.ChapterWhereInput = chapterStatus ? { status: chapterStatus } : {};
  const userWhere: Prisma.UserWhereInput = {
    ...(userStatus ? { status: userStatus } : {}),
    ...(userRole ? { role: userRole } : {}),
  };

  try {
    const [
      chapterTotal,
      memberTotal,
      userTotal,
      chaptersByStatus,
      usersByStatus,
      usersByRole,
    ] = await Promise.all([
      prisma.chapter.count({ where: chapterWhere }),
      prisma.member.count({ where: { chapter: chapterWhere } }),
      prisma.user.count({ where: userWhere }),
      prisma.chapter.groupBy({ by: ["status"], where: chapterWhere, _count: { _all: true } }),
      prisma.user.groupBy({ by: ["status"], where: userWhere, _count: { _all: true } }),
      prisma.user.groupBy({ by: ["role"], where: userWhere, _count: { _all: true } }),
    ]);

    return NextResponse.json({
      data: {
        filters: {
          chapterStatus: chapterStatus ?? null,
          userStatus: userStatus ?? null,
          userRole: userRole ?? null,
        },
        chapters: {
          total: chapterTotal,
          active: groupedCount(chaptersByStatus, "status", "ACTIVE"),
          inactive: groupedCount(chaptersByStatus, "status", "INACTIVE"),
          members: memberTotal,
        },
        users: {
          total: userTotal,
          active: groupedCount(usersByStatus, "status", "ACTIVE"),
          inactive: groupedCount(usersByStatus, "status", "INACTIVE"),
          pending: groupedCount(usersByStatus, "status", "PENDING"),
          superAdmins: groupedCount(usersByRole, "role", "SUPER_ADMIN"),
          chapterAdmins: groupedCount(usersByRole, "role", "CHAPTER_ADMIN"),
        },
      },
    });
  } catch (error) {
    console.error("Unable to load platform analytics:", error);
    return NextResponse.json({ error: "Unable to load platform analytics" }, { status: 500 });
  }
}
