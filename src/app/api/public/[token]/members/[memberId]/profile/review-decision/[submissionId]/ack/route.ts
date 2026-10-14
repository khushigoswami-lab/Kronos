import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";

import { requirePublicPin } from "@/lib/public-pin";

type RouteParams = {
  params: Promise<{ token: string; memberId: string; submissionId: string }>;
};

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { token, memberId, submissionId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const pinCheck = await requirePublicPin(request, chapter);
  if (pinCheck) return pinCheck;

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, email: true, status: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const alias = await resolvePublicProfileAliasForScopedMember({
    sourceChapterId: chapter.id,
    sourceMemberId: memberId,
  }, prisma);
  if (alias.kind === "CANONICAL_REDIRECT") {
    const access = await requireProfileAccess(request, {
      chapterSettings: chapter.settings,
      chapterId: chapter.id,
      memberId,
      recipient: resolveTrustedProfileOtpRecipient(member.email),
      allowConsumed: true,
    });
    if (!access.ok) return access.response;
    return NextResponse.json({
      error: "This profile has moved to its canonical member record",
      canonicalUrl: alias.canonicalUrl,
      requiresCanonicalOtpReverification: true,
    }, { status: 409 });
  }
  if (chapter.status !== "ACTIVE" || member.status !== "ACTIVE") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const access = await requireProfileAccess(request, {
    chapterSettings: chapter.settings,
    chapterId: chapter.id,
    memberId,
    recipient: resolveTrustedProfileOtpRecipient(member.email),
    allowConsumed: true,
  });
  if (!access.ok) return access.response;

  const result = await prisma.profileSubmission.updateMany({
    where: {
      id: submissionId,
      memberId,
      status: { in: ["APPROVED", "REJECTED"] },
      decisionAcknowledgedAt: null,
    },
    data: { decisionAcknowledgedAt: new Date() },
  });

  if (result.count !== 1) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
