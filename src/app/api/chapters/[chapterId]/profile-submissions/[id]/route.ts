import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { titleCaseName } from "@/lib/utils";
import { snapshotMemberProfile } from "@/lib/profile-snapshot";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  acquireProfileMemberLock,
  appendProfileRevision,
  buildPreservationEnvelope,
} from "@/lib/profile-preservation";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET submission detail with current profile for comparison
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { chapterId, id } = await params;
  const authorization = await authorizeChapterAction(
    await auth(),
    chapterId,
    "member.read",
  );
  if (!authorization.ok) return authorization.response;

  const submission = await prisma.profileSubmission.findFirst({
    where: {
      id,
      memberProfile: { is: { member: { is: { chapterId } } } },
    },
    include: {
      memberProfile: {
        include: {
          member: { select: { id: true, firstName: true, lastName: true, company: true, chapterId: true } },
        },
      },
      reviewer: { select: { id: true, firstName: true, lastName: true } },
    },
  });

  if (!submission || submission.memberProfile.member.chapterId !== chapterId) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  // For APPROVED submissions, use the pre-approval snapshot as "before" so the
  // diff table shows the original values, not the already-overwritten live state.
  // For PENDING/REJECTED the live profile is still accurate (no mutation happened).
  let currentProfile: unknown = submission.memberProfile;
  if (submission.status === "APPROVED") {
    const snapshot = await prisma.profileSnapshot.findFirst({
      where: { submissionId: id, source: "pre_approval" },
      orderBy: { triggeredAt: "desc" },
    });
    if (snapshot) {
      currentProfile = snapshot.snapshotJson;
    }
  }

  return NextResponse.json({
    data: {
      ...submission,
      member: submission.memberProfile.member,
    },
    currentProfile,
  });
}

// PUT approve or reject
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "profile.review.approve");
    if (!authorization.ok) return authorization.response;
    const actor = authorization.actor;

    const body = await request.json();
    const { action, rejectReason } = body;

    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const submission = await prisma.profileSubmission.findFirst({
    where: {
      id,
      status: "PENDING",
      memberProfile: { is: { member: { is: { chapterId } } } },
    },
    include: {
      memberProfile: { select: { memberId: true } },
    },
  });

    if (!submission) {
      return NextResponse.json({ error: "Submission not found or already reviewed" }, { status: 404 });
    }

    if (action === "reject") {
    const updated = await prisma.profileSubmission.update({
      where: { id },
      data: {
        status: "REJECTED",
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
        rejectReason: rejectReason || null,
      },
    });
      return NextResponse.json({ data: updated });
    }

  // Approve: write submitted data to MemberProfile
    const profileData = submission.submittedData as Record<string, unknown>;
    const memberId = submission.memberProfile.memberId;

  // Build update object from submitted fields (only include non-null values)
    const profileUpdate: Record<string, unknown> = {};
    const allowedFields = [
    "displayFirstName", "displayLastName", "companyName", "phoneNumber", "email",
    "bniCategory", "presentingCategory", "productsServices", "businessDescription",
    // BNI Asks & Gives — three one-line networking fields. Must be in the
    // whitelist or the admin's approval action silently drops them.
    "specificAsk", "generalAsk", "specificGive",
    "officeAddressLine1", "officeAddressLine2", "officeArea", "officeCity", "officeState", "officeCountry",
    "officeMapsLink",
    "companyLogoUrl", "memberPhotoUrl", "productServiceVideo", "productPhotos",
    // Photo crop positioning — three new optional float columns. Must be in
    // the whitelist or the admin's approval action silently drops them.
    "photoCropX", "photoCropY", "photoCropZoom",
    "gender", "bloodGroup", "maritalStatus", "childrenDetails", "spouseDetails",
    "residenceAddressLine1", "residenceAddressLine2", "residenceArea", "residenceCity", "residenceState", "residenceCountry",
    "residenceMapsLink",
  ];

    for (const field of allowedFields) {
      if (field in profileData) {
        profileUpdate[field] = profileData[field];
      }
    }

  // Normalize Display Names to our casing/title convention before save.
    if (typeof profileUpdate.displayFirstName === "string") {
      profileUpdate.displayFirstName = titleCaseName(profileUpdate.displayFirstName);
    }
    if (typeof profileUpdate.displayLastName === "string") {
      profileUpdate.displayLastName = titleCaseName(profileUpdate.displayLastName);
    }
    if (profileUpdate.maritalStatus === "Married") {
      profileUpdate.maritalStatus = "MARRIED";
    } else if (profileUpdate.maritalStatus === "Unmarried") {
      profileUpdate.maritalStatus = "UNMARRIED";
    }

  // Handle date fields separately
    if (profileData.joinDate) {
      profileUpdate.joinDate = new Date(profileData.joinDate as string);
    }
    if (profileData.dateOfBirth) {
      profileUpdate.dateOfBirth = new Date(profileData.dateOfBirth as string);
    }
    if ("hasChildren" in profileData) {
      profileUpdate.hasChildren = profileData.hasChildren === true || profileData.hasChildren === "true";
    }

    await prisma.$transaction(async (tx) => {
    await acquireProfileMemberLock(tx, chapterId, memberId);
    const beforeProfile = await tx.memberProfile.findUnique({ where: { memberId } });
    await snapshotMemberProfile(tx, {
      memberId,
      submissionId: submission.id,
      triggeredBy: actor.userId,
      source: "pre_approval",
    });
    if (beforeProfile) {
      await appendProfileRevision(tx, {
        chapterId,
        memberId,
        submissionId: submission.id,
        triggeredBy: actor.userId,
        sourceEvent: "submission.review.before",
        envelope: buildPreservationEnvelope({
          entityKind: "PROFILE",
          entityId: beforeProfile.id,
          revision: submission.revision,
          requestId: `profile-review:${submission.id}:before`,
          payload: beforeProfile,
        }),
      });
    }
    const updatedProfile = await tx.memberProfile.update({
      where: { memberId },
      data: profileUpdate,
    });
    await tx.profileSubmission.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
      },
    });
    // Auto-reject any other PENDING rows for the same member so a zombie
    // pending doesn't outlive the approved one. See sibling route file
    // for the full rationale.
    await tx.profileSubmission.updateMany({
      where: {
        memberId,
        status: "PENDING",
        id: { not: id },
      },
      data: {
        status: "REJECTED",
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
        rejectReason: "Superseded by approved submission",
      },
    });
    await appendProfileRevision(tx, {
      chapterId,
      memberId,
      submissionId: submission.id,
      triggeredBy: actor.userId,
      sourceEvent: "submission.review.after",
      envelope: buildPreservationEnvelope({
        entityKind: "PROFILE",
        entityId: updatedProfile.id,
        revision: submission.revision,
        requestId: `profile-review:${submission.id}:after`,
        payload: updatedProfile,
      }),
    });
    });

    return NextResponse.json({ data: { status: "APPROVED" } });
  } catch (error) {
    console.error("Error reviewing profile submission:", error);
    return NextResponse.json(
      { error: "Unable to review profile submission. Please retry." },
      { status: 500 },
    );
  }
}
