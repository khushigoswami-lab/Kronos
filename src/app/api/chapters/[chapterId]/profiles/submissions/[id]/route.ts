/**
 * Admin Profile Submission Review API
 * GET  /api/chapters/[chapterId]/profiles/submissions/[id] - Get submission detail
 * PUT  /api/chapters/[chapterId]/profiles/submissions/[id] - Approve/Reject submission
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reviewSubmissionSchema } from "@/lib/validations/profile";
import { snapshotMemberProfile } from "@/lib/profile-snapshot";

type Params = { chapterId: string; id: string };

// GET - Get a single submission with current vs submitted comparison
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<Params> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId, id } = await params;

    if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const submission = await prisma.profileSubmission.findUnique({
      where: { id },
      include: {
        memberProfile: {
          include: {
            member: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                company: true,
              },
            },
          },
        },
      },
    });

    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    // Verify this submission belongs to the chapter
    if (submission.memberProfile.member.id) {
      const member = await prisma.member.findUnique({
        where: { id: submission.memberProfile.memberId },
        select: { chapterId: true },
      });
      if (member?.chapterId !== chapterId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    return NextResponse.json({ data: submission });
  } catch (error) {
    console.error("Error fetching submission:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT - Approve or reject a submission
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<Params> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId, id } = await params;

    if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { status, reviewNote } = reviewSubmissionSchema.parse(body);

    const submission = await prisma.profileSubmission.findUnique({
      where: { id },
      include: { memberProfile: true },
    });

    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    if (submission.status !== "PENDING") {
      return NextResponse.json(
        { error: "Submission has already been reviewed" },
        { status: 400 }
      );
    }

    if (status === "APPROVED") {
      // Apply submitted data to the profile
      const submittedData = submission.submittedData as Record<string, unknown>;

      // Separate date fields that need conversion
      const profileUpdate: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(submittedData)) {
        if ((key === "joinDate" || key === "dateOfBirth") && typeof value === "string" && value) {
          profileUpdate[key] = new Date(value);
        } else if (key === "productPhotos") {
          profileUpdate[key] = value;
        } else {
          profileUpdate[key] = value;
        }
      }

      // Snapshot the pre-approval profile, apply the change, mark submission
      // approved, and auto-reject any other PENDING rows for the same
      // member — all atomic so the audit row matches the data on disk and
      // no zombie pendings outlive the approved one. The DB partial unique
      // index on (memberId) WHERE status='PENDING' makes the sibling
      // sweep redundant in normal operation, but covers existing legacy
      // multi-pending rows from before the constraint landed.
      await prisma.$transaction(async (tx) => {
        await snapshotMemberProfile(tx, {
          memberId: submission.memberProfile.memberId,
          submissionId: submission.id,
          triggeredBy: session.user.id,
          source: "pre_approval",
        });
        await tx.memberProfile.update({
          where: { id: submission.memberProfileId },
          data: profileUpdate,
        });
        await tx.profileSubmission.update({
          where: { id },
          data: {
            status: "APPROVED",
            reviewedBy: session.user.id,
            reviewedAt: new Date(),
            reviewNote,
          },
        });
        await tx.profileSubmission.updateMany({
          where: {
            memberId: submission.memberProfile.memberId,
            status: "PENDING",
            id: { not: id },
          },
          data: {
            status: "REJECTED",
            reviewedBy: session.user.id,
            reviewedAt: new Date(),
            rejectReason: "Superseded by approved submission",
          },
        });
      });
    } else {
      // Just mark as rejected
      await prisma.profileSubmission.update({
        where: { id },
        data: {
          status: "REJECTED",
          reviewedBy: session.user.id,
          reviewedAt: new Date(),
          reviewNote,
        },
      });
    }

    return NextResponse.json({
      message: `Submission ${status.toLowerCase()}`,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error reviewing submission:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
