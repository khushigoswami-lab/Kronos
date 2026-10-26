import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { titleCaseName } from "@/lib/utils";
import { normalizeProfileSubmission } from "@/lib/profile-submission-normalization";
import { validateSubmittedProfileMedia } from "@/lib/profile-submission-media";
import { snapshotMemberProfile } from "@/lib/profile-snapshot";
import { foreignMediaFields, submissionMedia } from "@/lib/profile-media-ownership";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  acquireProfileMemberLock,
  appendProfileRevision,
  buildPreservationEnvelope,
} from "@/lib/profile-preservation";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

const FOREIGN_MEDIA_APPROVAL_MESSAGE =
  "This submission contains media from another member or chapter. Ask the member to re-upload it, or reject the submission.";

// Thrown inside the approval transaction so it rolls back before any write.
class ForeignMediaError extends Error {
  constructor(readonly fields: string[]) {
    super(FOREIGN_MEDIA_APPROVAL_MESSAGE);
  }
}
class SubmissionNotPendingError extends Error {}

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
    const normalized = normalizeProfileSubmission(profileData);
    const media = await validateSubmittedProfileMedia(normalized.profile, {
      origin: new URL(request.url).origin,
    });
    const profileUpdate = media.profile;
    /* Legacy whitelist retained only for source-blame context.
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
  ]; */

  // Normalize Display Names to our casing/title convention before save.
    if (typeof profileUpdate.displayFirstName === "string") {
      profileUpdate.displayFirstName = titleCaseName(profileUpdate.displayFirstName);
    }
    if (typeof profileUpdate.displayLastName === "string") {
      profileUpdate.displayLastName = titleCaseName(profileUpdate.displayLastName);
    }

    await prisma.$transaction(async (tx) => {
    await acquireProfileMemberLock(tx, chapterId, memberId);
    // Re-read under the member lock: a member's resubmit rewrites a PENDING row in
    // place, so the first read may be stale. Ownership is judged against the
    // chapter stored on the member row, never the URL, and before any write.
    const locked = await tx.profileSubmission.findFirst({
      where: {
        id,
        status: "PENDING",
        memberProfile: { is: { member: { is: { chapterId } } } },
      },
      select: {
        submittedData: true,
        memberProfile: { select: { member: { select: { chapterId: true } } } },
      },
    });
    if (!locked) throw new SubmissionNotPendingError();
    // An empty chapter id fails closed: every per-chapter upload path is foreign to it.
    const owner = { chapterId: locked.memberProfile.member?.chapterId ?? "", memberId };
    const foreignFields = foreignMediaFields(submissionMedia(locked.submittedData), owner);
    for (const field of foreignMediaFields(submissionMedia(submission.submittedData), owner)) {
      if (!foreignFields.includes(field)) foreignFields.push(field);
    }
    if (foreignFields.length > 0) throw new ForeignMediaError(foreignFields);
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

    return NextResponse.json({ data: { status: "APPROVED", warnings: [...normalized.warnings, ...media.warnings] } });
  } catch (error) {
    if (error instanceof ForeignMediaError) {
      return NextResponse.json({ error: FOREIGN_MEDIA_APPROVAL_MESSAGE, fields: error.fields }, { status: 400 });
    }
    if (error instanceof SubmissionNotPendingError) {
      return NextResponse.json({ error: "Submission not found or already reviewed" }, { status: 404 });
    }
    console.error("Error reviewing profile submission:", error);
    return NextResponse.json(
      { error: "Unable to review profile submission. Please retry." },
      { status: 500 },
    );
  }
}
