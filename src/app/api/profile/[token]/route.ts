/**
 * Public Profile API Endpoint (No auth required)
 * GET  /api/profile/[token] - Get profile data by token
 * POST /api/profile/[token] - Submit profile changes
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePublicProfilePin } from "@/lib/public-pin";
import { profileSubmissionSchema } from "@/lib/validations/profile";
import {
  appendProfileRevision,
  canonicalJsonSha256,
  hasSubmissionReplay,
  submitProfileRevision,
} from "@/lib/profile-preservation";
import { FOREIGN_MEDIA_MESSAGE, foreignMediaFields, submissionMedia } from "@/lib/profile-media-ownership";
import { requireProfileAccess } from "@/lib/profile-access";
import { consumeProfileAccessGrantForSubmission } from "@/lib/profile-access-grant-service";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasWithPrisma,
} from "@/lib/profile-consolidation-route-adapter";

// GET /api/profile/[token] - Get member profile by public token
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const pinBlock = await requirePublicProfilePin(request, token, prisma);
    if (pinBlock) return pinBlock;

    const profile = await prisma.memberProfile.findUnique({
      where: { profileToken: token },
      include: {
        member: {
          select: {
            id: true,
            chapterId: true,
            firstName: true,
            lastName: true,
            email: true,
            company: true,
            category: true,
            joinDate: true,
            status: true,
            chapter: { select: { settings: true, status: true } },
          },
        },
      },
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Profile not found" },
        { status: 404 }
      );
    }

    const alias = await resolvePublicProfileAliasWithPrisma({
      sourceChapterId: profile.member.chapterId,
      sourceMemberId: profile.member.id,
      sourceProfileId: profile.id,
    }, prisma);
    if (alias.kind === "CANONICAL_REDIRECT") {
      return NextResponse.redirect(new URL(alias.canonicalUrl, request.url), 307);
    }

    // Legacy profile tokens retain historical read access for inactive members
    // and chapters. Chapter PIN and configured member OTP still authorize GET;
    // POST, uploads and draft/form routes keep their inactive-status denials.
    const access = await requireProfileAccess(request, {
      chapterSettings: profile.member.chapter.settings,
      chapterId: profile.member.chapterId,
      memberId: profile.member.id,
      recipient: resolveTrustedProfileOtpRecipient(profile.member.email),
    });
    if (!access.ok) return access.response;

    // Fetch all active members in the same chapter for the dropdown
    const chapterMembers = await prisma.member.findMany({
      where: { chapterId: profile.member.chapterId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
      orderBy: { firstName: "asc" },
    });

    // Chapter settings were loaded solely for authorization. Keep the original
    // public member projection and never serialize PIN/OTP policy metadata.
    const member = profile.member;
    return NextResponse.json({ data: { ...profile, member: {
      id: member.id, chapterId: member.chapterId,
      firstName: member.firstName, lastName: member.lastName, email: member.email,
      company: member.company, category: member.category, joinDate: member.joinDate,
    } }, members: chapterMembers });
  } catch (error) {
    console.error("Error fetching profile:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/profile/[token] - Submit profile changes
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const pinBlock = await requirePublicProfilePin(request, token, prisma);
    if (pinBlock) return pinBlock;

    const profile = await prisma.memberProfile.findUnique({
      where: { profileToken: token },
      include: {
        member: {
          select: {
            id: true,
            chapterId: true,
            email: true,
            status: true,
            chapter: { select: { settings: true, status: true } },
          },
        },
      },
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Profile not found" },
        { status: 404 }
      );
    }

    const alias = await resolvePublicProfileAliasWithPrisma({
      sourceChapterId: profile.member.chapterId,
      sourceMemberId: profile.memberId,
      sourceProfileId: profile.id,
    }, prisma);
    if (alias.kind === "CANONICAL_REDIRECT") {
      // This confirms only the old source grant/session. It deliberately does
      // not consume, issue, or reinterpret a source OTP as canonical access.
      const access = await requireProfileAccess(request, {
        chapterSettings: profile.member.chapter.settings,
        chapterId: profile.member.chapterId,
        memberId: profile.memberId,
        recipient: resolveTrustedProfileOtpRecipient(profile.member.email),
        allowConsumed: true,
      });
      if (!access.ok) return access.response;

      const receivedPayload = await request.json().catch(() => null);
      const requestId = typeof receivedPayload?.requestId === "string" && receivedPayload.requestId.length > 0
        ? receivedPayload.requestId
        : `legacy:profile-token-alias:${canonicalJsonSha256(receivedPayload)}`;
      const conflict = await preparePublicProfileAliasMutationConflictWithPrisma({
        sourceChapterId: profile.member.chapterId,
        sourceMemberId: profile.memberId,
        sourceProfileId: profile.id,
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

    if (profile.member.status !== "ACTIVE" || profile.member.chapter.status !== "ACTIVE") {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const recipient = resolveTrustedProfileOtpRecipient(profile.member.email);
    const access = await requireProfileAccess(request, {
      chapterSettings: profile.member.chapter.settings,
      chapterId: profile.member.chapterId,
      memberId: profile.memberId,
      recipient,
      allowConsumed: true,
    });
    if (!access.ok) return access.response;

    const body = await request.json();
    const { requestId: bodyRequestId, draftId, expectedDraftRevision, ...profileData } = body;
    const data = profileSubmissionSchema.parse(profileData);
    const clientRequestId = typeof bodyRequestId === "string" && bodyRequestId.length > 0
      ? bodyRequestId
      : null;
    const requestId = clientRequestId
      ? clientRequestId
      : `legacy:profile-token-submit:${canonicalJsonSha256(data)}`;
    // Same rule as the public member route: never write another member's or
    // chapter's media; a replay of an already-accepted request is left to
    // submitProfileRevision (original receipt, no second write).
    const foreignFields = foreignMediaFields(submissionMedia(data), {
      chapterId: profile.member.chapterId,
      memberId: profile.memberId,
    });
    if (
      foreignFields.length > 0 &&
      !(await hasSubmissionReplay(prisma, {
        chapterId: profile.member.chapterId,
        memberId: profile.memberId,
        requestId,
      }))
    ) {
      return NextResponse.json({ error: FOREIGN_MEDIA_MESSAGE, fields: foreignFields }, { status: 400 });
    }
    const result = await prisma.$transaction(async (tx) => {
      const submit = () => submitProfileRevision(tx, {
        chapterId: profile.member.chapterId,
        memberId: profile.memberId,
        profileData: data,
        requestId,
        draftId: typeof draftId === "string" ? draftId : undefined,
        expectedDraftRevision: typeof expectedDraftRevision === "number" ? expectedDraftRevision : undefined,
        legacy: !clientRequestId,
      });
      if (!access.required) return { kind: "write" as const, write: await submit() };
      if (!access.grant || !access.nonce || !recipient) return { kind: "denied" as const };
      return { kind: "grant" as const, result: await consumeProfileAccessGrantForSubmission(tx, {
        grantId: access.grant.id,
        nonce: access.nonce,
        chapterId: profile.member.chapterId,
        memberId: profile.memberId,
        recipient,
        requestId,
        payloadHash: canonicalJsonSha256(data),
        submit,
      }) };
    });
    if (result.kind === "denied") {
      return NextResponse.json({ error: "Profile verification is required" }, { status: 401 });
    }
    if (result.kind === "grant" && !result.result.ok) {
      const conflict = result.result.reason === "CONFLICT";
      return NextResponse.json({ error: conflict
        ? "This submission conflicts with an already-used verification"
        : "Profile verification is required" }, { status: conflict ? 409 : 401 });
    }
    const write = result.kind === "write" ? result.write : result.result.ok ? result.result.write : null;
    if (!write) return NextResponse.json({ error: "Profile verification is required" }, { status: 401 });
    if (!write.ok) {
      return NextResponse.json({ error: "Draft revision conflict", ...write }, { status: write.status });
    }

    return NextResponse.json(
      { data: write.submission, message: "Profile submitted for review" },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }

    console.error("Error submitting profile:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
