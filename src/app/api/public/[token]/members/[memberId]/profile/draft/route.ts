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

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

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
  if (member.status !== "ACTIVE") {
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

  return NextResponse.json({
    data: draft?.draftData ?? null,
    updatedAt: draft?.updatedAt?.toISOString() ?? null,
    draftId: draft?.id ?? null,
    revision: draft?.revision ?? null,
    closedDraft: sealedDraft,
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
  if (member.status !== "ACTIVE") {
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
