import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { pickMemberReviewDecision } from "@/lib/profile-reviews/member-review-decision";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { resolvePublicProfileAliasForScopedMember } from "@/lib/profile-consolidation-route-adapter";

import { requirePublicPin } from "@/lib/public-pin";

type RouteParams = { params: Promise<{ token: string; memberId: string }> };

/**
 * Count the keys in a `Json` value if and only if it's a plain object.
 * Defensive — `submittedData` is `Json` in Prisma; if some legacy row stored a
 * non-object (string, array, null), don't crash the public endpoint.
 */
function fieldCountOf(value: unknown): number {
  if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    return Object.keys(value as Record<string, unknown>).length;
  }
  return 0;
}

/**
 * GET — return the latest pending submission summary + most recent approval
 * timestamp. A chapter with profile OTP enabled still protects this metadata
 * because it reveals a member's review state.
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
    // A submission consumes edit access but its status remains available to
    // the same bound grant until the 30-minute expiry.
    allowConsumed: true,
  });
  if (!access.ok) return access.response;

  const [pending, lastApproved, reviewedSubmissions] = await Promise.all([
    prisma.profileSubmission.findFirst({
      where: { memberId, status: "PENDING" },
      orderBy: { submittedAt: "desc" },
      select: { id: true, submittedAt: true, submittedData: true },
    }),
    prisma.profileSubmission.findFirst({
      where: { memberId, status: "APPROVED" },
      orderBy: { reviewedAt: "desc" },
      select: { reviewedAt: true },
    }),
    prisma.profileSubmission.findMany({
      where: { memberId, status: { in: ["APPROVED", "REJECTED"] } },
      orderBy: { reviewedAt: "desc" },
      take: 10,
      select: {
        id: true,
        status: true,
        rejectReason: true,
        reviewedAt: true,
        decisionAcknowledgedAt: true,
      },
    }),
  ]);

  return NextResponse.json({
    pendingSubmission: pending
      ? {
          id: pending.id,
          submittedAt: pending.submittedAt.toISOString(),
          fieldCount: fieldCountOf(pending.submittedData),
        }
      : null,
    lastApprovedAt: lastApproved?.reviewedAt
      ? lastApproved.reviewedAt.toISOString()
      : null,
    reviewDecision: pickMemberReviewDecision(reviewedSubmissions),
  });
}
