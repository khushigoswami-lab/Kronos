import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";

const verifySchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
  razorpay_order_id: z.string().optional(),
  razorpay_payment_id: z.string().optional(),
  razorpay_signature: z.string().optional(),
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
  
  const { chapterId, moduleKeys, razorpay_order_id, razorpay_payment_id, razorpay_signature, bypassPayment } = parsed.data;

  // 1. Verify Signature if not bypassing
  if (!bypassPayment) {
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json({ error: "Missing payment details" }, { status: 400 });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
    }

    const generatedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (generatedSignature !== razorpay_signature) {
      return NextResponse.json({ error: "Payment verification failed" }, { status: 400 });
    }
  }

  // 2. Activate Account & Provision Subscriptions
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

      // Log payment history if there's a payment
      if (!bypassPayment && razorpay_payment_id) {
        await prisma.subscriptionPayment.create({
          data: {
            subscriptionId: sub.id,
            amount: modulePrice,
            currency: "INR",
            gatewayPaymentId: razorpay_payment_id,
            status: "SUCCESS",
          }
        });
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

  return NextResponse.json({
    data: { activated: true, alreadyActive: wasAlreadyActive, subscribedModules },
  });
}
