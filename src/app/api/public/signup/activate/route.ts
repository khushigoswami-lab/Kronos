import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";

const activateSchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
});

// POST /api/public/signup/activate
//
// STUB — no real charge happens here. Per
// docs/plans/2026-07-03-real-module-subscription-billing.md §5, a self-serve
// signup's CHAPTER_ADMIN user is created INACTIVE and can't log in until a
// real Razorpay payment webhook flips it to ACTIVE. That gateway isn't wired
// up yet (no credentials exist), so this route stands in for the webhook:
// clicking "Activate" on /onboarding/purchase calls this directly, no charge,
// flips status to ACTIVE, and creates a ChapterModuleSubscription row per
// selected module (no SubscriptionPayment row — there's no real payment to
// record). Replace with real webhook-driven activation once payment gateway
// credentials exist — see that doc's §3 and §9 open items.
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = activateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "chapterId is required" }, { status: 400 });
  }
  const { chapterId, moduleKeys } = parsed.data;

  const admin = await prisma.user.findFirst({
    where: { chapterId, role: "CHAPTER_ADMIN" },
  });

  if (!admin) {
    return NextResponse.json({ error: "Signup not found" }, { status: 404 });
  }

  const wasAlreadyActive = admin.status === "ACTIVE";

  if (!wasAlreadyActive) {
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: "ACTIVE" },
    });
  }

  let subscribedModules: string[] = [];
  if (moduleKeys.length > 0) {
    const modules = await prisma.module.findMany({
      where: { key: { in: moduleKeys }, status: "ACTIVE" },
    });

    const settings = await getPlatformSettings();
    const periodStart = new Date();
    const periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + settings.tenureMonths);

    for (const mod of modules) {
      await prisma.chapterModuleSubscription.upsert({
        where: { chapterId_moduleId: { chapterId, moduleId: mod.id } },
        create: {
          chapterId,
          moduleId: mod.id,
          status: "ACTIVE",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
        update: {},
      });
    }
    subscribedModules = modules.map((m) => m.key);

    if (subscribedModules.length > 0) {
      await prisma.chapter.update({
        where: { id: chapterId },
        data: { subscriptionRenewalDate: periodEnd },
      });
    }
  }

  return NextResponse.json({
    data: { activated: true, alreadyActive: wasAlreadyActive, subscribedModules },
  });
}
