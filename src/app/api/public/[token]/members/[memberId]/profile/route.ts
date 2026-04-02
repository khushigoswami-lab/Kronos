import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { verifyOtp } from "@/lib/otp";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

// GET current profile data (for pre-filling the form)
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: {
      id: true, firstName: true, lastName: true,
      company: true, category: true, email: true, joinDate: true,
    },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const profile = await prisma.memberProfile.findUnique({
    where: { memberId },
  });

  // If no profile exists, return defaults from Member table
  if (!profile) {
    return NextResponse.json({
      data: {
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        bniCategory: member.category,
        presentingCategory: "",
        phone: "",
        email: member.email?.startsWith("pending-") ? "" : member.email,
        joinDate: member.joinDate?.toISOString().split("T")[0],
      },
      hasExistingProfile: false,
    });
  }

  return NextResponse.json({
    data: {
      displayFirstName: profile.displayFirstName,
      displayLastName: profile.displayLastName,
      companyName: member.company,
      phone: profile.phone,
      email: profile.email,
      bniCategory: profile.bniCategory,
      presentingCategory: profile.presentingCategory,
      joinDate: profile.joinDate?.toISOString().split("T")[0],
      productsServices: profile.productsServices,
      businessDescription: profile.businessDescription,
      officeAddress: profile.officeAddress,
      photoUrl: profile.photoUrl,
      companyLogoUrl: profile.companyLogoUrl,
      videoUrl: profile.videoUrl,
      productPhotos: profile.productPhotos,
      dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: profile.maritalStatus,
      spouse: profile.spouse,
      children: profile.children,
      parents: profile.parents,
      residenceAddress: profile.residenceAddress,
    },
    hasExistingProfile: true,
  });
}

// POST submit profile (requires OTP verification)
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const body = await request.json();
  const { otpCode, ...profileData } = body;

  // Verify OTP
  if (!otpCode) {
    return NextResponse.json({ error: "OTP code is required" }, { status: 400 });
  }

  const otpValid = await verifyOtp(memberId, otpCode);
  if (!otpValid) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }

  // Validate profile data
  const parsed = profileSubmissionSchema.safeParse(profileData);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Compute diff against current profile
  const currentProfile = await prisma.memberProfile.findUnique({
    where: { memberId },
  });

  let diff: Record<string, { old: unknown; new: unknown }> | null = null;
  if (currentProfile) {
    diff = {};
    const currentData: Record<string, unknown> = {
      displayFirstName: currentProfile.displayFirstName,
      displayLastName: currentProfile.displayLastName,
      phone: currentProfile.phone,
      email: currentProfile.email,
      bniCategory: currentProfile.bniCategory,
      presentingCategory: currentProfile.presentingCategory,
      joinDate: currentProfile.joinDate?.toISOString().split("T")[0],
      productsServices: currentProfile.productsServices,
      businessDescription: currentProfile.businessDescription,
      officeAddress: currentProfile.officeAddress,
      photoUrl: currentProfile.photoUrl,
      companyLogoUrl: currentProfile.companyLogoUrl,
      videoUrl: currentProfile.videoUrl,
      productPhotos: currentProfile.productPhotos,
      dateOfBirth: currentProfile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: currentProfile.maritalStatus,
      spouse: currentProfile.spouse,
      children: currentProfile.children,
      parents: currentProfile.parents,
      residenceAddress: currentProfile.residenceAddress,
    };

    for (const [key, newVal] of Object.entries(parsed.data)) {
      const oldVal = currentData[key];
      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diff[key] = { old: oldVal ?? null, new: newVal ?? null };
      }
    }

    if (Object.keys(diff).length === 0) diff = null;
  }

  // Create submission
  const submission = await prisma.profileSubmission.create({
    data: {
      memberId,
      data: parsed.data as any,
      status: "PENDING",
      diff: diff as any,
    },
  });

  return NextResponse.json({
    data: submission,
    message: "Profile submitted for review",
  });
}
