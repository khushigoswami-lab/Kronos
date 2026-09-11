import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createOrderSchema = z.object({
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

  const parsed = createOrderSchema.safeParse(body);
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
    // Bypass payment for zero-amount checkout
    return NextResponse.json({
      data: { bypassPayment: true, amount: 0 },
    });
  }

  try {
    const ZOHO_CLIENT_ID = process.env.ZOHO_CLIENT_ID || "1000.0432MQVS689RWLAANUU0RDIYKXMB8X";
    const ZOHO_CLIENT_SECRET = process.env.ZOHO_CLIENT_SECRET || "2da4030a885db3871dab8bf91bb970afb7c57339fe";
    const ZOHO_ACCOUNT_ID = process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID || process.env.ZOHO_ACCOUNT_ID || "60035396803";

    // 1. Get Zoho OAuth Token (Refresh Token Grant)
    const ZOHO_REFRESH_TOKEN = process.env.ZOHO_REFRESH_TOKEN || "1000.d2aaa7483244002cd213dc30c7c20171.f658675bcbc884efa2251de426b42419";
    const tokenParams = new URLSearchParams();
    tokenParams.append("grant_type", "refresh_token");
    tokenParams.append("client_id", ZOHO_CLIENT_ID);
    tokenParams.append("client_secret", ZOHO_CLIENT_SECRET);
    tokenParams.append("refresh_token", ZOHO_REFRESH_TOKEN);
    // scope is not required when refreshing a token
    
    // Using zoho.in based on previous Razorpay (India) setup
    const tokenRes = await fetch("https://accounts.zoho.in/oauth/v2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams.toString()
    });

    if (!tokenRes.ok) {
      throw new Error("Failed to authenticate with Zoho");
    }

    const tokenData = await tokenRes.json();
    if (tokenData.error) {
      throw new Error(`Zoho Auth Error: ${tokenData.error}`);
    }
    const accessToken = tokenData.access_token;

    // 2. Create Payment Session
    const sessionRes = await fetch(`https://payments.zoho.in/api/v1/payment_sessions?account_id=${ZOHO_ACCOUNT_ID}`, {
      method: "POST",
      headers: {
        "Authorization": `Zoho-oauthtoken ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: totalAmount,
        currency: "INR",
        reference_id: `receipt_${chapterId.substring(0, 10)}_${Date.now()}`,
        description: "Chapter Module Subscriptions",
        customer: {
          email: admin.email,
          name: `${admin.firstName} ${admin.lastName}`
        },
        return_url: `${process.env.NEXT_PUBLIC_APP_URL || 'https://bni.letsdoitsmartly.com'}/onboarding/purchase?chapterId=${chapterId}&status=success`
      })
    });

    if (!sessionRes.ok) {
      const errBody = await sessionRes.text();
      console.error("Zoho session error:", errBody);
      throw new Error(`Failed to create Zoho payment session: ${errBody}`);
    }

    const sessionData = await sessionRes.json();

    return NextResponse.json({
      data: {
        bypassPayment: false,
        payment_session_id: sessionData.payment_session_id || sessionData.id,
        amount: totalAmount,
        currency: "INR",
      },
    });
  } catch (error: any) {
    console.error("Zoho order creation failed:", error);
    return NextResponse.json({ error: error.message || "Failed to create payment order" }, { status: 500 });
  }
}
