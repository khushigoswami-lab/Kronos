import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import { titleCaseName } from "@/lib/utils";
import {
  appendProfileRevision,
  canonicalJsonSha256,
  hasSubmissionReplay,
  submitProfileRevision,
} from "@/lib/profile-preservation";
import { FOREIGN_MEDIA_MESSAGE, foreignMediaFields, submissionMedia } from "@/lib/profile-media-ownership";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { consumeProfileAccessGrantForSubmission } from "@/lib/profile-access-grant-service";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasForScopedMember,
} from "@/lib/profile-consolidation-route-adapter";
import {
  sendProfileSubmissionConfirmationEmail,
  sendProfileSubmissionAdminNotificationEmail,
} from "@/lib/email";

import { requirePublicPin } from "@/lib/public-pin";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

// GET current profile data (for pre-filling the form)
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;
  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: {
      id: true, firstName: true, lastName: true,
      company: true, category: true, email: true, joinDate: true, status: true,
    },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  const alias = await resolvePublicProfileAliasForScopedMember({
    sourceChapterId: chapter.id,
    sourceMemberId: memberId,
  }, prisma);
  if (alias.kind === "CANONICAL_REDIRECT") {
    return NextResponse.redirect(new URL(alias.canonicalUrl, request.url), 307);
  }
  if (chapter.status !== "ACTIVE" || member.status !== "ACTIVE") {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient: resolveTrustedProfileOtpRecipient(member.email),
  });
  if (!access.ok) return access.response;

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

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const alias = await resolvePublicProfileAliasForScopedMember({
    sourceChapterId: chapter.id,
    sourceMemberId: memberId,
  }, prisma);
  if (alias.kind === "CANONICAL_REDIRECT") {
    const sourceRecipient = resolveTrustedProfileOtpRecipient(member.email);
    const sourceAccess = await requireProfileAccess(request, {
      chapterSettings: chapter.settings,
      chapterId: chapter.id,
      memberId,
      recipient: sourceRecipient,
      allowConsumed: true,
    });
    if (!sourceAccess.ok) return sourceAccess.response;

    const receivedPayload = await request.json().catch(() => null);
    const requestId = typeof receivedPayload?.requestId === "string" && receivedPayload.requestId.length > 0
      ? receivedPayload.requestId
      : `legacy:submit-alias:${canonicalJsonSha256(receivedPayload)}`;
    const conflict = await preparePublicProfileAliasMutationConflictWithPrisma({
      sourceChapterId: chapter.id,
      sourceMemberId: memberId,
      sourceProfileId: alias.sourceProfileId,
      requestId,
      mutationKind: "SUBMISSION",
      receivedPayload,
    }, prisma);
    if (conflict.kind !== "ALIAS_MUTATION_CONFLICT") {
      return NextResponse.json({ error: "Profile alias changed; retry the canonical profile URL" }, { status: 409 });
    }
    await prisma.$transaction((tx) => appendProfileRevision(tx, conflict.sourceArchive));
    return NextResponse.json({
      error: "This profile has moved to its canonical member record",
      canonicalUrl: conflict.canonicalUrl,
      requiresCanonicalOtpReverification: true,
    }, { status: conflict.status });
  }
  if (chapter.status !== "ACTIVE" || member.status !== "ACTIVE") {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const recipient = resolveTrustedProfileOtpRecipient(member.email);
  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient,
    // An acknowledged final request can replay D's canonical receipt after a
    // lost response, while a new payload still fails in the transaction.
    allowConsumed: true,
  });
  if (!access.ok) return access.response;

  const body = await request.json();
  const { otpCode: _legacyOtpCode, requestId: bodyRequestId, draftId, expectedDraftRevision, ...profileData } = body;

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
  const clientRequestId = typeof bodyRequestId === "string" && bodyRequestId.length > 0
    ? bodyRequestId
    : null;
  const requestId = clientRequestId
    ? clientRequestId
    : `legacy:submit:${canonicalJsonSha256(parsed.data)}`;
  // Reject media that belongs to another member or chapter (for example a
  // restored previous-chapter draft). Runs before the transaction so nothing is
  // written and an ON-policy verification grant is not consumed. A replay of a
  // request that was already accepted is left to submitProfileRevision, which
  // returns the original receipt and never writes a second submission.
  const foreignFields = foreignMediaFields(submissionMedia(parsed.data), { chapterId: chapter.id, memberId });
  if (
    foreignFields.length > 0 &&
    !(await hasSubmissionReplay(prisma, { chapterId: chapter.id, memberId, requestId }))
  ) {
    return NextResponse.json({ error: FOREIGN_MEDIA_MESSAGE, fields: foreignFields }, { status: 400 });
  }
  const submit = (tx: any) => submitProfileRevision(tx, {
    chapterId: chapter.id,
    memberId,
    profileData: parsed.data,
    requestId,
    draftId: typeof draftId === "string" ? draftId : undefined,
    expectedDraftRevision: typeof expectedDraftRevision === "number" ? expectedDraftRevision : undefined,
    legacy: !clientRequestId,
  });
  const result = await prisma.$transaction(async (tx) => {
    if (!access.required) return { kind: "write" as const, write: await submit(tx) };
    if (!access.grant || !access.nonce || !recipient) return { kind: "denied" as const, reason: "EXPIRED" as const };
    return {
      kind: "grant" as const,
      result: await consumeProfileAccessGrantForSubmission(tx, {
        grantId: access.grant.id,
        nonce: access.nonce,
        chapterId: chapter.id,
        memberId,
        recipient,
        requestId,
        payloadHash: canonicalJsonSha256(parsed.data),
        submit: () => submit(tx),
      }),
    };
  });
  if (result.kind === "denied") {
    return NextResponse.json({ error: "Profile verification is required" }, { status: 401 });
  }
  let write;
  if (result.kind === "write") {
    write = result.write;
  } else {
    if (!result.result.ok) {
      const reason = result.result.reason;
      return NextResponse.json(
        { error: reason === "CONFLICT" ? "This submission conflicts with an already-used verification" : "Profile verification is required" },
        { status: reason === "CONFLICT" ? 409 : 401 },
      );
    }
    write = result.result.write;
  }
  if (!write.ok) {
    return NextResponse.json({ error: "This draft was already submitted or changed in another session", ...write }, { status: write.status });
  }
  const submission = write.submission;
  const isCreated = write.created;

  // Pending-replaces-pending: at most one PENDING submission per member at
  // any time. If the member already has one, UPDATE it in place with the
  // latest payload — don't create a second row that would confuse the
  // admin reviewer. The DB partial unique index on (memberId) WHERE
  // status='PENDING' is the last line of defence.


          // Make sure memberProfileId is current — the row may pre-date a
          // MemberProfile create above on a fresh member.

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
  return NextResponse.json({
    data: submission,
    message: "Profile submitted for review",
  });
}
