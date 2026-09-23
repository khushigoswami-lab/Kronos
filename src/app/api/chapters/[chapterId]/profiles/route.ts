/**
 * Admin Profiles API
 * GET  /api/chapters/[chapterId]/profiles - List all member profiles
 * POST /api/chapters/[chapterId]/profiles - Generate profile links for all members
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

// GET - List all member profiles with submission counts
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId } = await params;

    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const profiles = await prisma.memberProfile.findMany({
      where: { member: { chapterId } },
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            category: true,
            status: true,
          },
        },
        _count: {
          select: {
            submissions: { where: { status: "PENDING" } },
          },
        },
      },
      orderBy: { member: { firstName: "asc" } },
    });

    return NextResponse.json({ data: profiles });
  } catch (error) {
    console.error("Error fetching profiles:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST - Generate profile links for all active members who don't have one
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId } = await params;

    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Find active members without a profile
    const membersWithoutProfile = await prisma.member.findMany({
      where: {
        chapterId,
        status: "ACTIVE",
        profile: null,
      },
      select: { id: true, firstName: true, lastName: true, email: true, company: true, category: true },
    });

    if (membersWithoutProfile.length === 0) {
      return NextResponse.json({
        data: [],
        message: "All active members already have profile links",
      });
    }

    // Create profiles for each member
    const profiles = await prisma.$transaction(
      membersWithoutProfile.map((member) =>
        prisma.memberProfile.create({
          data: {
            memberId: member.id,
            displayFirstName: member.firstName,
            displayLastName: member.lastName,
            email: member.email,
            companyName: member.company,
            bniCategory: member.category,
          },
        })
      )
    );

    return NextResponse.json(
      {
        data: profiles,
        message: `Created ${profiles.length} profile links`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error generating profiles:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
