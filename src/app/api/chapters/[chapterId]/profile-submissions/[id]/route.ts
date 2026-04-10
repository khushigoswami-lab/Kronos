import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string; id: string }> };

// GET submission detail with current profile for comparison
export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id, member: { chapterId } },
    include: {
      member: { select: { id: true, firstName: true, lastName: true, company: true } },
      reviewer: { select: { firstName: true, lastName: true } },
    },
  });

  if (!submission) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  const currentProfile = submission.memberId
    ? await prisma.memberProfile.findUnique({
        where: { memberId: submission.memberId },
      })
    : null;

  return NextResponse.json({
    data: submission,
    currentProfile: currentProfile || null,
  });
}

// PUT approve or reject
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  const { chapterId, id } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const { action, rejectReason } = body;

  if (!["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const submission = await prisma.profileSubmission.findFirst({
    where: { id, member: { chapterId }, status: "PENDING" },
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

  // Approve: write data to MemberProfile via upsert in a transaction
  const profileData = submission.data as any;

  await prisma.$transaction([
    prisma.memberProfile.upsert({
      where: { memberId: submission.memberId },
      create: {
        memberId: submission.memberId,
        displayFirstName: profileData.displayFirstName,
        displayLastName: profileData.displayLastName,
        phone: profileData.phone || null,
        email: profileData.email || null,
        bniCategory: profileData.bniCategory || null,
        presentingCategory: profileData.presentingCategory || null,
        joinDate: profileData.joinDate ? new Date(profileData.joinDate) : null,
        productsServices: profileData.productsServices || null,
        businessDescription: profileData.businessDescription || null,
        officeAddress: profileData.officeAddress || undefined,
        photoUrl: profileData.photoUrl || null,
        companyLogoUrl: profileData.companyLogoUrl || null,
        videoUrl: profileData.videoUrl || null,
        productPhotos: profileData.productPhotos || [],
        dateOfBirth: profileData.dateOfBirth ? new Date(profileData.dateOfBirth) : null,
        maritalStatus: profileData.maritalStatus || null,
        spouse: profileData.spouse || undefined,
        children: profileData.children || undefined,
        parents: profileData.parents || undefined,
        residenceAddress: profileData.residenceAddress || undefined,
      },
      update: {
        displayFirstName: profileData.displayFirstName,
        displayLastName: profileData.displayLastName,
        phone: profileData.phone || null,
        email: profileData.email || null,
        bniCategory: profileData.bniCategory || null,
        presentingCategory: profileData.presentingCategory || null,
        joinDate: profileData.joinDate ? new Date(profileData.joinDate) : null,
        productsServices: profileData.productsServices || null,
        businessDescription: profileData.businessDescription || null,
        officeAddress: profileData.officeAddress || undefined,
        photoUrl: profileData.photoUrl || null,
        companyLogoUrl: profileData.companyLogoUrl || null,
        videoUrl: profileData.videoUrl || null,
        productPhotos: profileData.productPhotos || [],
        dateOfBirth: profileData.dateOfBirth ? new Date(profileData.dateOfBirth) : null,
        maritalStatus: profileData.maritalStatus || null,
        spouse: profileData.spouse || undefined,
        children: profileData.children || undefined,
        parents: profileData.parents || undefined,
        residenceAddress: profileData.residenceAddress || undefined,
      },
    }),
    prisma.profileSubmission.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
      },
    }),
  ]);

  return NextResponse.json({ data: { status: "APPROVED" } });
}
