import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { titleCaseName } from "@/lib/utils";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

const updateProfileSchema = z.object({
  displayFirstName: z.string().trim().min(1).max(50).optional(),
  displayLastName: z.string().trim().min(1).max(50).optional(),
  memberPhotoUrl: z.string().trim().min(1).max(500).optional(),
});

/**
 * PUT /api/chapters/:chapterId/members/:id/profile
 *
 * Admin/operator path to correct live MemberProfile fields used by PPT
 * (display name + photo URL) without going through the OTP public form.
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id: memberId } = await params;

    const access = await authorizeChapterAction(session, chapterId, "profile.review.approve");
    if (!access.ok) return access.response;

    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateProfileSchema.parse(body);
    if (
      data.displayFirstName === undefined &&
      data.displayLastName === undefined &&
      data.memberPhotoUrl === undefined
    ) {
      return NextResponse.json(
        { error: "At least one profile field is required" },
        { status: 400 },
      );
    }

    const profileFields = {
      ...(data.displayFirstName !== undefined
        ? { displayFirstName: titleCaseName(data.displayFirstName) }
        : {}),
      ...(data.displayLastName !== undefined
        ? { displayLastName: titleCaseName(data.displayLastName) }
        : {}),
      ...(data.memberPhotoUrl !== undefined
        ? { memberPhotoUrl: data.memberPhotoUrl }
        : {}),
    };

    const profile = await prisma.memberProfile.upsert({
      where: { memberId },
      create: {
        memberId,
        displayFirstName: profileFields.displayFirstName ?? member.firstName,
        displayLastName: profileFields.displayLastName ?? member.lastName,
        ...profileFields,
      },
      update: profileFields,
    });

    return NextResponse.json({ data: profile });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("Error updating member profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
