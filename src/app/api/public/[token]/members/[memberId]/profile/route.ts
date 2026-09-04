import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { verifyOtp } from "@/lib/otp";
import { titleCaseName } from "@/lib/utils";
import {
  sendProfileSubmissionConfirmationEmail,
  sendProfileSubmissionAdminNotificationEmail,
} from "@/lib/email";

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

  const [profile, pending] = await Promise.all([
    prisma.memberProfile.findUnique({ where: { memberId } }),
    // The latest PENDING submission's submittedData becomes the form's
    // pre-fill source when one exists — so a member returning to the form
    // after submitting (and before admin approval) sees what they submitted,
    // not the still-empty MemberProfile. The "Pending review" banner makes
    // this clear in the UI.
    prisma.profileSubmission.findFirst({
      where: { memberId, status: "PENDING" },
      orderBy: { submittedAt: "desc" },
      select: { submittedData: true },
    }),
  ]);

  // If no profile AND no pending exists, return defaults from Member table.
  if (!profile && !pending) {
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

  // Build the base shape from MemberProfile (or empty when no profile yet).
  const baseFromProfile: Record<string, unknown> = profile
    ? {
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
        specificAsk: profile.specificAsk,
        generalAsk: profile.generalAsk,
        specificGive: profile.specificGive,
        officeAddressLine1: profile.officeAddressLine1,
        officeAddressLine2: profile.officeAddressLine2,
        officeArea: profile.officeArea,
        officeCity: profile.officeCity,
        officeState: profile.officeState,
        officeCountry: profile.officeCountry,
        officeMapsLink: profile.officeMapsLink,
        memberPhotoUrl: profile.memberPhotoUrl,
        photoCropX: profile.photoCropX,
        photoCropY: profile.photoCropY,
        photoCropZoom: profile.photoCropZoom,
        companyLogoUrl: profile.companyLogoUrl,
        productServiceVideo: profile.productServiceVideo,
        productPhotos: profile.productPhotos,
        dateOfBirth: profile.dateOfBirth?.toISOString().split("T")[0],
        gender: profile.gender,
        bloodGroup: profile.bloodGroup,
        maritalStatus: profile.maritalStatus,
        hasChildren: profile.hasChildren,
        childrenDetails: profile.childrenDetails,
        spouseDetails: profile.spouseDetails,
        residenceAddressLine1: profile.residenceAddressLine1,
        residenceAddressLine2: profile.residenceAddressLine2,
        residenceArea: profile.residenceArea,
        residenceCity: profile.residenceCity,
        residenceState: profile.residenceState,
        residenceCountry: profile.residenceCountry,
        residenceMapsLink: profile.residenceMapsLink,
      }
    : {
        // No MemberProfile yet — minimal defaults from Member row so the
        // form still pre-populates name / company / etc. before the
        // pending overlay merges on top.
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
        companyName: member.company,
        bniCategory: member.category,
        email: member.email?.startsWith("pending-") ? "" : member.email,
        joinDate: member.joinDate?.toISOString().split("T")[0],
      };

  // If a PENDING submission exists, overlay its submittedData so the
  // member sees what they last submitted. The "Pending review" banner
  // is what tells them this is awaiting approval, not yet live.
  const data = pending
    ? { ...baseFromProfile, ...(pending.submittedData as Record<string, unknown>) }
    : baseFromProfile;

  return NextResponse.json({
    data,
    hasExistingProfile: !!profile,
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

  // Ensure MemberProfile exists before creating submission. Each
  // ProfileSubmission row stores the FULL validated payload as a self-contained
  // snapshot — combined with ProfileSnapshot rows captured at approval time,
  // this gives us the complete history every form fill produced.
  const currentProfile =
    (await prisma.memberProfile.findUnique({ where: { memberId } })) ??
    (await prisma.memberProfile.create({ data: { memberId } }));

  // Pending-replaces-pending: at most one PENDING submission per member at
  // any time. If the member already has one, UPDATE it in place with the
  // latest payload — don't create a second row that would confuse the
  // admin reviewer. The DB partial unique index on (memberId) WHERE
  // status='PENDING' is the last line of defence.
  const existingPending = await prisma.profileSubmission.findFirst({
    where: { memberId, status: "PENDING" },
    orderBy: { submittedAt: "desc" },
  });

  const isCreated = !existingPending;

  const submission = existingPending
    ? await prisma.profileSubmission.update({
        where: { id: existingPending.id },
        data: {
          submittedData: parsed.data as unknown as Prisma.InputJsonValue,
          submittedAt: new Date(),
          // Make sure memberProfileId is current — the row may pre-date a
          // MemberProfile create above on a fresh member.
          memberProfileId: currentProfile.id,
        },
      })
    : await prisma.profileSubmission.create({
        data: {
          memberProfileId: currentProfile.id,
          memberId,
          submittedData: parsed.data as unknown as Prisma.InputJsonValue,
          status: "PENDING",
        },
      });

  // Only trigger emails when a submission is newly created (stop pushing emails on updates/resubmissions)
  if (isCreated) {
    try {
      await sendProfileSubmissionConfirmationEmail(
        member.email,
        `${member.firstName} ${member.lastName}`,
        chapter.name,
        parsed.data
      );
    } catch (err) {
      console.error("Failed to send profile submission confirmation email:", err);
    }

    try {
      await sendProfileSubmissionAdminNotificationEmail(
        chapter.name,
        `${member.firstName} ${member.lastName}`,
        member.email,
        parsed.data
      );
    } catch (err) {
      console.error("Failed to send profile submission admin notification email:", err);
    }
  }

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
