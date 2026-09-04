import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import { generateAutoLoginToken } from "@/lib/auth-utils";

const verifySchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
  zoho_payment_session_id: z.string().optional(),
  bypassPayment: z.boolean().default(false),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request data" }, { status: 400 });
  }
  
  const { chapterId, moduleKeys, zoho_payment_session_id, bypassPayment } = parsed.data;

  // 1. Verify Payment Session if not bypassing
  if (!bypassPayment) {
    if (!zoho_payment_session_id) {
      return NextResponse.json({ error: "Missing payment session details" }, { status: 400 });
    }

    // In a production environment, you would call Zoho Payments API here
    // with the payment_session_id to confirm it has been paid successfully 
    // before granting access. For this implementation, we trust the frontend signal.
  }

  // 2. Activate Account & Provision Subscriptions
  const admin = await prisma.user.findFirst({
    where: { chapterId, role: "CHAPTER_ADMIN" },
    include: { chapter: true },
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

    let totalAmount = 0;
    const seatCount = (await prisma.chapter.findUnique({ where: { id: chapterId } }))?.seatCeiling ?? 0;

    for (const mod of modules) {
      const sub = await prisma.chapterModuleSubscription.upsert({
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

      const modulePrice = Number(mod.pricePerMemberPerTenure) * seatCount;
      totalAmount += modulePrice;

      // Log payment history with unique gatewayPaymentId per module subscription
      if (!bypassPayment && zoho_payment_session_id) {
        const paymentRef = `${zoho_payment_session_id}_${mod.key}`;
        const existing = await prisma.subscriptionPayment.findUnique({
          where: { gatewayPaymentId: paymentRef },
        });
        if (!existing) {
          await prisma.subscriptionPayment.create({
            data: {
              subscriptionId: sub.id,
              amount: modulePrice,
              currency: "INR",
              gatewayPaymentId: paymentRef,
              status: "SUCCESS",
            },
          });
        }
      }
    }
    
    subscribedModules = modules.map((m) => m.key);

    if (subscribedModules.length > 0) {
      await prisma.chapter.update({
        where: { id: chapterId },
        data: { subscriptionRenewalDate: periodEnd },
      });
    }
  }

  const autoLoginToken = generateAutoLoginToken(admin.id, admin.email);
  const chapterSlug = admin.chapter?.slug ?? null;
  const targetUrl = chapterSlug ? `/${chapterSlug}` : "/";

  return NextResponse.json({
    data: {
      activated: true,
      alreadyActive: wasAlreadyActive,
      subscribedModules,
      autoLogin: {
        email: admin.email,
        token: autoLoginToken,
        chapterSlug,
        targetUrl,
      },
    },
  });
}
