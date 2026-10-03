import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export async function POST(request: NextRequest) {
  if (!process.env.WORKER_API_KEY || request.headers.get("x-api-key") !== process.env.WORKER_API_KEY) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const settings = await prisma.platformSettings.findUnique({ where: { id: "singleton" } });
  const graceEnd = new Date(Date.now() - (settings?.gracePeriodDays ?? 0) * 86400000);
  const result = await prisma.chapterModuleSubscription.updateMany({ where: { status: "ACTIVE", currentPeriodEnd: { lte: graceEnd }, chapter: { isReferenceChapter: false }, module: { billingModel: "PER_MEMBER_PER_TENURE" } }, data: { status: "EXPIRED" } });
  return NextResponse.json({ data: { expiredModules: result.count } });
}
