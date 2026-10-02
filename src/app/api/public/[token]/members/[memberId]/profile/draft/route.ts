import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { checkOtp } from "@/lib/otp";
import { canonicalJsonSha256, saveProfileDraftRevision } from "@/lib/profile-preservation";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

/**
 * GET — return the latest in-progress draft for the member, or `null` if none.
 *
 * Not OTP-gated: drafts contain partial form data the member already typed
 * locally; the URL is already token-protected and the data is not sensitive
 * enough to warrant a second factor on a read.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const draft = await prisma.profileDraft.findFirst({
    where: { memberId, state: "EDITING" },
    orderBy: { updatedAt: "desc" },
  });
  const sealedDraft = draft
    ? null
    : await prisma.profileDraft.findFirst({
        where: { memberId, state: { not: "EDITING" } },
        orderBy: { updatedAt: "desc" },
        select: { id: true, revision: true, state: true },
      });

  return NextResponse.json({
    data: draft?.draftData ?? null,
    updatedAt: draft?.updatedAt?.toISOString() ?? null,
    draftId: draft?.id ?? null,
    revision: draft?.revision ?? null,
    closedDraft: sealedDraft,
  });
}

/**
 * PUT — upsert the draft for this member. Body: `{ otpCode, draftData }`.
 *
 * Uses `checkOtp` (NON-consuming) so members can autosave many times within
 * a single OTP-verified session without burning their one-shot OTP. Final
 * submission still goes through `verifyOtp` (consuming) on the POST route.
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Invalid token" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const otpCode: unknown = body?.otpCode;
  const draftData: unknown = body?.draftData;

  if (typeof otpCode !== "string" || otpCode.length === 0) {
    return NextResponse.json({ error: "OTP code is required" }, { status: 400 });
  }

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

  const ok = await checkOtp(memberId, otpCode);
  if (!ok) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }

  // Cast: zod validation is intentionally skipped — drafts are partial and
  // messy by design. Prisma will accept any JSON-serializable value.
  const requestId = typeof body?.requestId === "string" && body.requestId.length > 0
    ? body.requestId
    : `legacy:draft:${canonicalJsonSha256(draftData)}`;
  const result = await prisma.$transaction((tx) => saveProfileDraftRevision(tx, {
    chapterId: chapter.id,
    memberId,
    draftData,
    requestId,
    draftId: typeof body?.draftId === "string" ? body.draftId : undefined,
    expectedRevision: typeof body?.expectedRevision === "number" ? body.expectedRevision : undefined,
    startNewDraft: body?.startNewDraft === true,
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
