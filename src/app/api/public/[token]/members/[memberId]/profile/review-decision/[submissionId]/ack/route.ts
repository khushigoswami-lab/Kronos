import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";

type RouteParams = {
  params: Promise<{ token: string; memberId: string; submissionId: string }>;
};

export async function PATCH(_request: NextRequest, { params }: RouteParams) {
  const { token, memberId, submissionId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, email: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const access = await requireProfileAccess(_request, {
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
