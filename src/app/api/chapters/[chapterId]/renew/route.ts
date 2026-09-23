import { NextRequest, NextResponse } from "next/server";
import { addMonths } from "date-fns";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";

// STUB — no real charge happens here, mirroring the existing
// /api/public/signup/activate stub. Replace with a real payment-gateway
// charge once one exists.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { chapterId } = await params;
  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await getPlatformSettings();
  const subscriptionRenewalDate = addMonths(new Date(), settings.tenureMonths);

  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate, renewalPaymentFailedAt: null },
  });

  await prisma.chapterModuleSubscription.updateMany({
    where: { chapterId, status: "ACTIVE" },
    data: { currentPeriodEnd: subscriptionRenewalDate },
  });

  return NextResponse.json({ data: { subscriptionRenewalDate: chapter.subscriptionRenewalDate } });
}
