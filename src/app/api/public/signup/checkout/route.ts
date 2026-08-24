import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getRazorpayClient } from "@/lib/razorpay/client";
import { getPlatformSettings } from "@/lib/billing-settings";

const checkoutSchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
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

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
  });

  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }

  const seatCount = chapter.seatCeiling ?? 0;
  let totalAmount = 0;

  if (moduleKeys.length > 0) {
    const modules = await prisma.module.findMany({
      where: { key: { in: moduleKeys }, status: "ACTIVE" },
    });
    
    for (const mod of modules) {
      totalAmount += Number(mod.pricePerMemberPerTenure) * seatCount;
    }
  }

  if (totalAmount <= 0) {
    // Bypass Razorpay for zero-amount checkout
    return NextResponse.json({
      data: { bypassPayment: true, amount: 0 },
    });
  }

  try {
    const rzp = getRazorpayClient();
    // Razorpay amount is in subunits (paise for INR)
    const amountInPaise = Math.round(totalAmount * 100);

    const order = await rzp.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: `receipt_${chapterId.substring(0, 10)}_${Date.now()}`,
    });

    return NextResponse.json({
      data: {
        bypassPayment: false,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
      },
    });
  } catch (error) {
    console.error("Razorpay order creation failed:", error);
    return NextResponse.json({ error: "Failed to create payment order" }, { status: 500 });
  }
}
