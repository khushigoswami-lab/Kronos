import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { zohoClient } from "@/lib/zoho";
import { evaluateVoucherFormula } from "@/lib/voucher-formula";

const createOrderSchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
  voucherCode: z.string().trim().optional(),
});

/**
 * Valid voucher codes that set the total price to ₹1 (useful for testing live gateway transactions)
 */
export const ONE_RUPEE_VOUCHERS = new Set(["TEST1RS", "1RS", "ONE", "VOUCHER1", "TEST1", "ONEINR"]);

/**
 * Step 1: Server-Authoritative Session Creator
 * Validates server pricing, stores pending order in DB state machine,
 * and creates a Zoho Payments session via server-to-server API.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "chapterId is required" }, { status: 400 });
  }
  const { chapterId, moduleKeys, voucherCode } = parsed.data;

  // 1. Fetch chapter & admin details
  const [chapter, admin] = await Promise.all([
    prisma.chapter.findUnique({ where: { id: chapterId } }),
    prisma.user.findFirst({ where: { chapterId, role: "CHAPTER_ADMIN" } }),
  ]);

  if (!chapter) {
    return NextResponse.json({ success: false, error: "Chapter not found" }, { status: 404 });
  }
  if (!admin) {
    return NextResponse.json({ success: false, error: "Signup admin not found" }, { status: 404 });
  }

  // 2. Authoritative server-side pricing calculation (Never trust client amount)
  const seatCount = chapter.seatCeiling ?? 0;
  let totalAmount = 0;
  let activeModules: Array<{ key: string; name: string; pricePerMemberPerTenure: any }> = [];

  if (moduleKeys.length > 0) {
    activeModules = await prisma.module.findMany({
      where: { key: { in: moduleKeys }, status: "ACTIVE" },
      select: { key: true, name: true, pricePerMemberPerTenure: true },
    });

    for (const mod of activeModules) {
      totalAmount += Number(mod.pricePerMemberPerTenure) * seatCount;
    }
  }

  // 3. Handle voucher discounts (dynamic from DB with test fallback)
  let appliedVoucher: string | null = null;
  if (voucherCode) {
    const normalized = voucherCode.trim().toUpperCase();
    const now = new Date();

    // Check database voucher first
    const dbVoucher = await prisma.voucher.findUnique({
      where: { code: normalized },
    });

    if (dbVoucher) {
      if (!dbVoucher.isActive) {
        return NextResponse.json(
          { success: false, error: `Voucher "${normalized}" is currently disabled` },
          { status: 400 }
        );
      }
      if (dbVoucher.validFrom && now < dbVoucher.validFrom) {
        return NextResponse.json(
          { success: false, error: `Voucher "${normalized}" is not active yet` },
          { status: 400 }
        );
      }
      if (dbVoucher.validUntil && now > dbVoucher.validUntil) {
        return NextResponse.json(
          { success: false, error: `Voucher "${normalized}" has expired` },
          { status: 400 }
        );
      }
      if (dbVoucher.maxUses !== null && dbVoucher.usedCount >= dbVoucher.maxUses) {
        return NextResponse.json(
          { success: false, error: `Voucher "${normalized}" has reached its maximum redemptions` },
          { status: 400 }
        );
      }

      if (dbVoucher.minOrderValue !== null && totalAmount < Number(dbVoucher.minOrderValue)) {
        return NextResponse.json(
          { success: false, error: `Minimum order value of ₹${Number(dbVoucher.minOrderValue)} required for voucher "${normalized}"` },
          { status: 400 }
        );
      }

      if (dbVoucher.minModuleCount !== null && activeModules.length < dbVoucher.minModuleCount) {
        return NextResponse.json(
          { success: false, error: `Voucher "${normalized}" requires at least ${dbVoucher.minModuleCount} modules to be selected` },
          { status: 400 }
        );
      }

      if (dbVoucher.applicableChapters && dbVoucher.applicableChapters.length > 0) {
        if (!dbVoucher.applicableChapters.includes(chapterId)) {
          return NextResponse.json(
            { success: false, error: `Voucher "${normalized}" is not valid for this chapter` },
            { status: 400 }
          );
        }
      }

      appliedVoucher = normalized;
      const val = Number(dbVoucher.discountValue);
      if (dbVoucher.discountType === "FIXED_TOTAL") {
        totalAmount = val;
      } else if (dbVoucher.discountType === "PERCENTAGE") {
        let discount = Math.round((totalAmount * val) / 100);
        if (dbVoucher.maxDiscountCap !== null) {
          discount = Math.min(discount, Number(dbVoucher.maxDiscountCap));
        }
        totalAmount = Math.max(0, totalAmount - discount);
      } else if (dbVoucher.discountType === "FLAT_DISCOUNT") {
        totalAmount = Math.max(0, totalAmount - val);
      } else if (dbVoucher.discountType === "CUSTOM_FORMULA") {
        const formulaRes = evaluateVoucherFormula(dbVoucher.customFormula || "", {
          cartTotal: totalAmount,
          moduleCount: activeModules.length,
          formulaTarget: (dbVoucher.formulaTarget as any) || "DISCOUNT",
        });
        if (!formulaRes.valid) {
          return NextResponse.json(
            { success: false, error: `Voucher formula error: ${formulaRes.error}` },
            { status: 400 }
          );
        }
        totalAmount = formulaRes.finalPrice;
      }
    } else if (ONE_RUPEE_VOUCHERS.has(normalized)) {
      appliedVoucher = normalized;
      if (activeModules.length > 0) {
        totalAmount = 1; // All modules cost 1 INR total!
      }
    } else {
      return NextResponse.json(
        { success: false, error: `Invalid voucher code "${voucherCode}".` },
        { status: 400 }
      );
    }
  }

  // 4. Handle zero-amount or free bypass
  if (totalAmount <= 0) {
    return NextResponse.json({
      success: true,
      data: {
        bypassPayment: true,
        amount: 0,
        currency: "INR",
        reference_id: `FREE-${Date.now().toString(36).toUpperCase()}`,
        payments_session_id: null,
      },
    });
  }

  // 5. Generate unique reference ID
  const referenceId = "ORD-" + crypto.randomBytes(8).toString("hex").toUpperCase();

  // 6. Record pending checkout in database state machine
  const insertCheckout = async () => {
    return prisma.pendingCheckout.create({
      data: {
        referenceId,
        chapterId,
        customerEmail: admin.email.toLowerCase().trim(),
        customerName: `${admin.firstName} ${admin.lastName}`.trim(),
        payload: {
          chapterId,
          chapterName: chapter.name,
          moduleKeys: activeModules.map((m) => m.key),
          seatCount,
          appliedVoucher,
          unitPrices: activeModules.map((m) => ({
            key: m.key,
            name: m.name,
            price: Number(m.pricePerMemberPerTenure),
          })),
        },
        totalAmount,
        currency: "INR",
        status: "pending",
      },
    });
  };

  try {
    await insertCheckout();
  } catch (dbErr: any) {
    console.warn("[create_order] Initial insert failed, attempting table self-healing:", dbErr?.message);
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PendingCheckout" (
          "referenceId" TEXT NOT NULL PRIMARY KEY,
          "chapterId" TEXT NOT NULL,
          "customerEmail" TEXT NOT NULL,
          "customerName" TEXT,
          "customerPhone" TEXT,
          "payload" JSONB NOT NULL,
          "totalAmount" DECIMAL(10,2) NOT NULL,
          "currency" TEXT NOT NULL DEFAULT 'INR',
          "paymentsSessionId" TEXT UNIQUE,
          "paymentId" TEXT UNIQUE,
          "signature" TEXT,
          "status" TEXT NOT NULL DEFAULT 'pending',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS "PendingCheckout_status_idx" ON "PendingCheckout"("status");
        CREATE INDEX IF NOT EXISTS "PendingCheckout_customerEmail_idx" ON "PendingCheckout"("customerEmail");
        CREATE INDEX IF NOT EXISTS "PendingCheckout_chapterId_idx" ON "PendingCheckout"("chapterId");
      `);
      await insertCheckout();
    } catch (retryErr: any) {
      console.error("[create_order] Database error saving pending checkout after self-heal:", retryErr);
      return NextResponse.json(
        { success: false, error: "Internal server error initializing order." },
        { status: 500 }
      );
    }
  }

  // 6. Request Zoho Payments Session
  const accountId =
    process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID ||
    process.env.ZOHO_ACCOUNT_ID ||
    "60035396803";

  if (!accountId) {
    console.error("[create_order] Missing ZOHO_ACCOUNT_ID in environment variables");
    return NextResponse.json(
      { success: false, error: "Payment gateway account ID is not configured." },
      { status: 503 }
    );
  }

  try {
    const sessionResult = await zohoClient.createPaymentSession({
      accountId,
      amount: totalAmount,
      currency: "INR",
      description: `Order ${referenceId} - ${chapter.name}`,
      referenceNumber: referenceId,
      maxRetryCount: 3,
      metaData: [
        { key: "reference_id", value: referenceId },
        { key: "chapter_id", value: chapterId },
        { key: "email", value: admin.email },
      ],
    });

    const paymentsSessionId = sessionResult.paymentsSessionId;

    // Update pending checkout with session ID
    await prisma.pendingCheckout.update({
      where: { referenceId },
      data: { paymentsSessionId },
    });

    return NextResponse.json({
      success: true,
      data: {
        bypassPayment: false,
        payments_session_id: paymentsSessionId,
        reference_id: referenceId,
        total_amount: totalAmount,
        applied_voucher: appliedVoucher,
        currency: "INR",
        account_id: accountId,
        api_key:
          process.env.NEXT_PUBLIC_ZOHO_API_KEY ||
          process.env.ZOHO_API_KEY ||
          "1003.2d44007cbc28ce3285119f4ac758d854.702587377c1ecdb22019c757d7c668f0",
      },
    });
  } catch (gatewayErr: any) {
    console.error("[create_order] Zoho Payment Session creation failed:", gatewayErr);

    // Mark pending order as failed
    await prisma.pendingCheckout
      .update({
        where: { referenceId },
        data: { status: "failed" },
      })
      .catch(() => {});

    return NextResponse.json(
      {
        success: false,
        error: gatewayErr.message || "Failed to initialize payment gateway session.",
      },
      { status: 502 }
    );
  }
}
