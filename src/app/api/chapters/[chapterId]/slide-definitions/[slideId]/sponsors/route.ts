/**
 * GET /api/chapters/:chapterId/slide-definitions/:slideId/sponsors
 *
 * Returns the members assigned to the RoleDefinition mapped to this slide,
 * in ChapterDesignation.order order. Used by the slide-manager
 * SponsorVideosField to render member-name-labeled video upload rows for
 * sponsor_video_sequence slides (Silver Sponsor 1/2/3, etc.).
 *
 * Empty result is normal — slide isn't DESIGNATION-mapped, or the mapped
 * role has no members assigned. Caller should handle gracefully.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

interface RouteParams {
  params: Promise<{ chapterId: string; slideId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { chapterId, slideId } = await params;

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    // 1. Find the role mapped to this slide (if any). RoleSlideMapping is
    //    unique per (chapterId, slideId), so at most one row exists per chapter.
    const mapping = await prisma.roleSlideMapping.findFirst({
      where: { slideId, chapterId },
      select: {
        roleDefinitionId: true,
        roleDefinition: { select: { id: true, name: true } },
      },
    });

    if (!mapping) {
      return NextResponse.json({
        data: { roleId: null, roleName: null, members: [] },
      });
    }

    // 2. Pull the members assigned to that role, in ChapterDesignation.order.
    const designations = await prisma.chapterDesignation.findMany({
      where: { chapterId, roleDefinitionId: mapping.roleDefinitionId },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            company: true,
            category: true,
            profile: { select: { companyName: true } },
          },
        },
      },
    });

    const members = designations.map((d) => {
      const company = (d.member.profile?.companyName || d.member.company || "").trim();
      return {
        id: d.member.id,
        firstName: d.member.firstName,
        lastName: d.member.lastName,
        fullName: `${d.member.firstName} ${d.member.lastName}`,
        company,
      };
    });

    return NextResponse.json({
      data: {
        roleId: mapping.roleDefinitionId,
        roleName: mapping.roleDefinition.name,
        members,
      },
    });
  } catch (error) {
    console.error("Error fetching slide sponsors:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
