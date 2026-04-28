import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { verifyOtp } from "@/lib/otp";
import { titleCaseName } from "@/lib/utils";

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

  // If no profile exists, return defaults from Member table.
  // Use the same flat-column shape as the populated branch so the client's
  // parseProfileResponseIntoFormData() works on either response.
  if (!profile) {
    return NextResponse.json({
      data: {
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        bniCategory: member.category,
        presentingCategory: "",
        phoneNumber: "",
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
      phoneNumber: profile.phoneNumber,
      email: profile.email,
      bniCategory: profile.bniCategory,
      presentingCategory: profile.presentingCategory,
      joinDate: (profile.joinDate || member.joinDate)?.toISOString().split("T")[0],
      productsServices: profile.productsServices,
      businessDescription: profile.businessDescription,
      officeAddressLine1: profile.officeAddressLine1,
      officeAddressLine2: profile.officeAddressLine2,
      officeArea: profile.officeArea,
      officeCity: profile.officeCity,
      officeState: profile.officeState,
      officeCountry: profile.officeCountry,
      memberPhotoUrl: profile.memberPhotoUrl,
      photoCropX: profile.photoCropX,
      photoCropY: profile.photoCropY,
      photoCropZoom: profile.photoCropZoom,
      companyLogoUrl: profile.companyLogoUrl,
      productServiceVideo: profile.productServiceVideo,
      productPhotos: profile.productPhotos,
      dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: profile.maritalStatus,
      hasChildren: profile.hasChildren,
      childrenDetails: profile.childrenDetails,
      hasParents: profile.hasParents,
      parentsDetails: profile.parentsDetails,
      spouseDetails: profile.spouseDetails,
      residenceAddressLine1: profile.residenceAddressLine1,
      residenceAddressLine2: profile.residenceAddressLine2,
      residenceArea: profile.residenceArea,
      residenceCity: profile.residenceCity,
      residenceState: profile.residenceState,
      residenceCountry: profile.residenceCountry,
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

  // Normalize Display Names to our convention (caps / Dr. / CA spacing),
  // preserving the author's spelling. See src/lib/utils/title-case-name.mjs.
  parsed.data.displayFirstName = titleCaseName(parsed.data.displayFirstName);
  parsed.data.displayLastName = titleCaseName(parsed.data.displayLastName);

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
      phoneNumber: currentProfile.phoneNumber,
      email: currentProfile.email,
      bniCategory: currentProfile.bniCategory,
      presentingCategory: currentProfile.presentingCategory,
      joinDate: currentProfile.joinDate?.toISOString().split("T")[0],
      productsServices: currentProfile.productsServices,
      businessDescription: currentProfile.businessDescription,
      officeAddressLine1: currentProfile.officeAddressLine1,
      officeAddressLine2: currentProfile.officeAddressLine2,
      officeArea: currentProfile.officeArea,
      officeCity: currentProfile.officeCity,
      officeState: currentProfile.officeState,
      officeCountry: currentProfile.officeCountry,
      memberPhotoUrl: currentProfile.memberPhotoUrl,
      photoCropX: currentProfile.photoCropX,
      photoCropY: currentProfile.photoCropY,
      photoCropZoom: currentProfile.photoCropZoom,
      companyLogoUrl: currentProfile.companyLogoUrl,
      productServiceVideo: currentProfile.productServiceVideo,
      productPhotos: currentProfile.productPhotos,
      dateOfBirth: currentProfile.dateOfBirth?.toISOString().split("T")[0],
      maritalStatus: currentProfile.maritalStatus,
      hasChildren: currentProfile.hasChildren,
      childrenDetails: currentProfile.childrenDetails,
      hasParents: currentProfile.hasParents,
      parentsDetails: currentProfile.parentsDetails,
      spouseDetails: currentProfile.spouseDetails,
      residenceAddressLine1: currentProfile.residenceAddressLine1,
      residenceAddressLine2: currentProfile.residenceAddressLine2,
      residenceArea: currentProfile.residenceArea,
      residenceCity: currentProfile.residenceCity,
      residenceState: currentProfile.residenceState,
      residenceCountry: currentProfile.residenceCountry,
    };

    for (const [key, newVal] of Object.entries(parsed.data)) {
      const oldVal = currentData[key];
      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diff[key] = { old: oldVal ?? null, new: newVal ?? null };
      }
    }

    if (Object.keys(diff).length === 0) diff = null;
  }

  // Ensure MemberProfile exists before creating submission
  const memberProfile = currentProfile ?? await prisma.memberProfile.create({
    data: { memberId },
  });

  // Create submission
  const submission = await prisma.profileSubmission.create({
    data: {
      memberProfileId: memberProfile.id,
      memberId,
      submittedData: parsed.data as unknown as Prisma.InputJsonValue,
      status: "PENDING",
    },
  });

  // Wipe any in-progress draft now that the member has submitted. The submission
  // is already committed at this point — a transient DB error here must NOT
  // surface as a 5xx and trick the member into resubmitting (creating a duplicate
  // ProfileSubmission). A stale draft is harmless; the next submit cleans it up.
  try {
    await prisma.profileDraft.deleteMany({ where: { memberId } });
  } catch (err) {
    console.error("[profile.submit] draft cleanup failed", { memberId, err });
  }

  return NextResponse.json({
    data: submission,
    message: "Profile submitted for review",
  });
}
