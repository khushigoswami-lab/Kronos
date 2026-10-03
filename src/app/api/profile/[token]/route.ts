/**
 * Public Profile API Endpoint (No auth required)
 * GET  /api/profile/[token] - Get profile data by token
 * POST /api/profile/[token] - Submit profile changes
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { canonicalJsonSha256, submitProfileRevision } from "@/lib/profile-preservation";

// GET /api/profile/[token] - Get member profile by public token
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const profile = await prisma.memberProfile.findUnique({
      where: { profileToken: token },
      include: {
        member: {
          select: {
            id: true,
            chapterId: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            category: true,
            joinDate: true,
          },
        },
      },
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Profile not found" },
        { status: 404 }
      );
    }

    // Fetch all active members in the same chapter for the dropdown
    const chapterMembers = await prisma.member.findMany({
      where: { chapterId: profile.member.chapterId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
      orderBy: { firstName: "asc" },
    });

    return NextResponse.json({ data: profile, members: chapterMembers });
  } catch (error) {
    console.error("Error fetching profile:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/profile/[token] - Submit profile changes
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const profile = await prisma.memberProfile.findUnique({
      where: { profileToken: token },
      include: { member: { select: { chapterId: true } } },
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Profile not found" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const { requestId: bodyRequestId, draftId, expectedDraftRevision, ...profileData } = body;
    const data = profileSubmissionSchema.parse(profileData);
    const clientRequestId = typeof bodyRequestId === "string" && bodyRequestId.length > 0
      ? bodyRequestId
      : null;
    const requestId = clientRequestId
      ? clientRequestId
      : `legacy:profile-token-submit:${canonicalJsonSha256(data)}`;
    const write = await prisma.$transaction((tx) => submitProfileRevision(tx, {
      chapterId: profile.member.chapterId,
      memberId: profile.memberId,
      profileData: data,
      requestId,
      draftId: typeof draftId === "string" ? draftId : undefined,
      expectedDraftRevision: typeof expectedDraftRevision === "number" ? expectedDraftRevision : undefined,
      legacy: !clientRequestId,
    }));
    if (!write.ok) {
      return NextResponse.json({ error: "Draft revision conflict", ...write }, { status: write.status });
    }

    return NextResponse.json(
      { data: write.submission, message: "Profile submitted for review" },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }

    console.error("Error submitting profile:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
