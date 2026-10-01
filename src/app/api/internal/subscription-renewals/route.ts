import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Daily cron target — STUB renewal check: no real charge is attempted (no
// payment gateway exists yet). It only starts the grace clock by setting
// renewalPaymentFailedAt for chapters whose subscriptionRenewalDate has
// passed. Idempotent: the `renewalPaymentFailedAt: null` filter means a
// chapter is only marked once; the actual renewal path (currently the stub
// "Renew now" button, later a real gateway charge) is what clears it.
export async function POST(request: NextRequest) {
  const apiKey = request.headers.get("x-api-key");
  const workerApiKey = process.env.WORKER_API_KEY;
  if (!workerApiKey || apiKey !== workerApiKey) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const result = await prisma.chapter.updateMany({
    where: {
      subscriptionRenewalDate: { lt: now },
      renewalPaymentFailedAt: null,
      // Reference/demo chapters are permanently exempt from renewal enforcement.
      // (slug was historically "kronos", now "test-kronos" — use the flag instead)
      isReferenceChapter: false,
    },
    data: { renewalPaymentFailedAt: now },
  });

  return NextResponse.json({ data: { markedOverdue: result.count } });
}
