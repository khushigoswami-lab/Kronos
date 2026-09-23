import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { titleCaseName } from "@/lib/utils";
import { snapshotMemberProfile } from "@/lib/profile-snapshot";
import { hasDesignation, isChapterOperator, ROLE_SLUGS } from "@/lib/authorization";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET submission detail with current profile for comparison
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id },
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
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const isOperator = await isChapterOperator(session.user, chapterId);
  const isVp = await hasDesignation(session.user, chapterId, ROLE_SLUGS.VP);
  const canReview = isOperator || isVp;
  if (!canReview) {
    return NextResponse.json(
      { error: "Forbidden: Vice President or Chapter Admin access required" },
      { status: 403 },
    );
  }

  const body = await request.json();
  const { action, rejectReason } = body;

  if (!["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id, status: "PENDING" },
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
        reviewedBy: session.user.id,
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
    await snapshotMemberProfile(tx, {
      memberId,
      submissionId: submission.id,
      triggeredBy: session.user.id,
      source: "pre_approval",
    });
    await tx.memberProfile.update({
      where: { memberId },
      data: profileUpdate,
    });
    await tx.profileSubmission.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedBy: session.user.id,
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
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
        rejectReason: "Superseded by approved submission",
      },
    });
  });

  return NextResponse.json({ data: { status: "APPROVED" } });
}
