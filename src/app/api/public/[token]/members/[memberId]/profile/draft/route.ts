import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { appendProfileRevision, canonicalJsonSha256, saveProfileDraftRevision } from "@/lib/profile-preservation";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import {
  preparePublicProfileAliasMutationConflictWithPrisma,
  resolvePublicProfileAliasForScopedMember,
} from "@/lib/profile-consolidation-route-adapter";
import {
  createProfileConsolidationRepository,
  readCanonicalProfileConsolidationContext,
} from "@/lib/profile-consolidation";

import { requirePublicPin } from "@/lib/public-pin";
import {
  FOREIGN_MEDIA_MESSAGE,
  draftMedia,
  foreignMediaFields,
  scrubDraftMedia,
  type DraftMediaFallback,
} from "@/lib/profile-media-ownership";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

function payloadsDiffer(canonicalPayload: unknown, sourcePayload: unknown): boolean {
  if (canonicalPayload === sourcePayload) return false;
  try {
    return canonicalJsonSha256(canonicalPayload) !== canonicalJsonSha256(sourcePayload);
  } catch {
    return JSON.stringify(canonicalPayload) !== JSON.stringify(sourcePayload);
  }
}

// The live profile's media, used to repair a restored draft whose media
// references belong to someone else (a previous chapter's files).
function liveMediaFallback(profile: {
  memberPhotoUrl?: string | null;
  companyLogoUrl?: string | null;
  productServiceVideo?: string | null;
  productPhotos?: unknown;
  photoCropX?: number | null;
  photoCropY?: number | null;
  photoCropZoom?: number | null;
} | null): DraftMediaFallback {
  if (!profile) return null;
  return {
    photoUrl: profile.memberPhotoUrl ?? null,
    companyLogoUrl: profile.companyLogoUrl ?? null,
    videoUrl: profile.productServiceVideo ?? null,
    productPhotos: Array.isArray(profile.productPhotos)
      ? profile.productPhotos.filter((entry): entry is string => typeof entry === "string")
      : null,
    photoCropX: profile.photoCropX ?? null,
    photoCropY: profile.photoCropY ?? null,
    photoCropZoom: profile.photoCropZoom ?? null,
  };
}

/*
 * GET — return the latest in-progress draft for the member, or `null` if none.
 * ON-policy chapters require the bound access grant before exposing a draft.
 * Existing chapters without the setting remain OFF until an administrator
 * explicitly enables profile verification.
 */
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
    select: { id: true, email: true, status: true },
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

  const head = await prisma.profileDraft.findUnique({ where: { memberId } });
  const draft = head?.state === "EDITING" ? head : null;
  const sealedDraft = !draft && head
    ? { id: head.id, revision: head.revision, state: head.state }
    : null;

  const profile = await prisma.memberProfile.findFirst({
    where: { memberId, member: { is: { chapterId: chapter.id } } },
    select: {
      id: true,
      memberPhotoUrl: true,
      companyLogoUrl: true,
      productServiceVideo: true,
      productPhotos: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
    },
  });
  // Neither the canonical draft nor a restored previous-chapter draft may hand
  // the form another member's or chapter's media (production bug: restored
  // /uploads/<otherChapter>/<otherMember>/video-v1.mp4 landed in a submission).
  const mediaOwner = { chapterId: chapter.id, memberId };
  const mediaFallback = liveMediaFallback(profile);
  const draftData = scrubDraftMedia(draft?.draftData ?? null, mediaOwner, mediaFallback);

  let consolidatedDraft: {
    draftData: unknown;
    sourceLabel: string;
    revision: number;
  } | null = null;

  if (profile) {
    const repository = createProfileConsolidationRepository(prisma);
    const context = await readCanonicalProfileConsolidationContext({
      canonicalChapterId: chapter.id,
      canonicalMemberId: memberId,
      canonicalProfileId: profile.id,
      access: {
        canonicalChapterId: chapter.id,
        canonicalMemberId: memberId,
        authorized: true,
      },
    }, repository);

    if (context.kind === "CONSOLIDATION_INTEGRITY_FAILURE") {
      return NextResponse.json(
        { error: "Retained source history could not be verified" },
        { status: 409 },
      );
    }
    if (context.kind === "HISTORY_DENIED") {
      return NextResponse.json(
        { error: "Current canonical profile access is required" },
        { status: 403 },
      );
    }
    if (context.kind === "CONSOLIDATION_CONTEXT" && context.sourceDraft?.state === "EDITING") {
      const canonicalPayload = draftData;
      const sourcePayload = scrubDraftMedia(context.sourceDraft.draftData, mediaOwner, mediaFallback);
      if (payloadsDiffer(canonicalPayload, sourcePayload)) {
        consolidatedDraft = {
          draftData: sourcePayload,
          sourceLabel: "Previous chapter draft",
          revision: context.sourceDraft.revision,
        };
      }
    }
  }

  return NextResponse.json({
    data: draftData,
    updatedAt: draft?.updatedAt?.toISOString() ?? null,
    draftId: draft?.id ?? null,
    revision: draft?.revision ?? null,
    closedDraft: sealedDraft,
    consolidatedDraft,
  });
}

/*
 * PUT — upsert the draft for this member. The HttpOnly grant is validated
 * server-side and drafts stay non-consuming; only final submit consumes it.
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, email: true, status: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const alias = await resolvePublicProfileAliasForScopedMember({
    sourceChapterId: chapter.id,
    sourceMemberId: memberId,
  }, prisma);
  if (alias.kind === "CANONICAL_REDIRECT") {
    const sourceAccess = await requireProfileAccess(request, {
      chapterSettings: chapter.settings,
      chapterId: chapter.id,
      memberId,
      recipient: resolveTrustedProfileOtpRecipient(member.email),
    });
    if (!sourceAccess.ok) return sourceAccess.response;

    const receivedPayload = await request.json().catch(() => null);
    const requestId = typeof receivedPayload?.requestId === "string" && receivedPayload.requestId.length > 0
      ? receivedPayload.requestId
      : `legacy:draft-alias:${canonicalJsonSha256(receivedPayload)}`;
    const conflict = await preparePublicProfileAliasMutationConflictWithPrisma({
      sourceChapterId: chapter.id,
      sourceMemberId: memberId,
      sourceProfileId: alias.sourceProfileId,
      requestId,
      mutationKind: "DRAFT",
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

  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient: resolveTrustedProfileOtpRecipient(member.email),
  });
  if (!access.ok) return access.response;

  const body = await request.json().catch(() => null);
  const draftData: unknown = body?.draftData;

  if (
    draftData === null ||
    draftData === undefined ||
    typeof draftData !== "object" ||
    Array.isArray(draftData)
  ) {
    return NextResponse.json(
      { error: "draftData must be an object" },
      { status: 400 }
    );
  }

  // Reject media that belongs to another member or chapter before anything is
  // written (a restored previous-chapter draft carries such paths).
  const foreignFields = foreignMediaFields(draftMedia(draftData), { chapterId: chapter.id, memberId });
  if (foreignFields.length > 0) {
    return NextResponse.json({ error: FOREIGN_MEDIA_MESSAGE, fields: foreignFields }, { status: 400 });
  }

  // Cast: zod validation is intentionally skipped Ã¢â‚¬â€ drafts are partial and
  // messy by design. Prisma will accept any JSON-serializable value.
  const clientRequestId = typeof body?.requestId === "string" && body.requestId.length > 0
    ? body.requestId
    : null;
  const requestId = clientRequestId
    ? clientRequestId
    : `legacy:draft:${canonicalJsonSha256(draftData)}`;
  const result = await prisma.$transaction((tx) => saveProfileDraftRevision(tx, {
    chapterId: chapter.id,
    memberId,
    draftData,
    requestId,
    draftId: typeof body?.draftId === "string" ? body.draftId : undefined,
    expectedRevision: typeof body?.expectedRevision === "number" ? body.expectedRevision : undefined,
    startNewDraft: body?.startNewDraft === true,
    legacy: !clientRequestId,
  }));
  if (!result.ok) {
    return NextResponse.json({
      error: "This draft was already submitted or changed in another session",
      ...result,
    }, { status: result.status });
  }

  return NextResponse.json({
    data: {
      id: result.entityId,
      memberId,
      revision: result.revision,
      replayed: result.replayed,
    },
  });
}
