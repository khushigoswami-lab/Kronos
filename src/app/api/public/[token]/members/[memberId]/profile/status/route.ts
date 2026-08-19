import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { pickMemberReviewDecision } from "@/lib/profile-reviews/member-review-decision";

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
 * timestamp. Public-facing metadata only; no submission contents are exposed,
 * so this endpoint is intentionally NOT OTP-gated.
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
