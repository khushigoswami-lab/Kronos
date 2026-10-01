import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { zohoClient } from "@/lib/zoho";
import { evaluateVoucherFormula } from "@/lib/voucher-formula";
import {
  computeVoucherCartTotal,
  DEFAULT_TRIAL_APPLICABLE_MODULES,
} from "@/lib/voucher-pricing";
import { memberBandIdSchema, memberBandUpperBound } from "@/lib/validations/member-bands";
import { getPlatformSettings } from "@/lib/billing-settings";
import {
  bandUpgradeDelta,
  monthsRemainingUntil,
  DEFAULT_TENURE_MONTHS,
  resolveSeatUpgradeBandId,
} from "@/lib/billing/proration";
import { ONE_RUPEE_VOUCHERS, ONE_RUPEE_PPT_VOUCHERS } from "@/lib/billing/one-rupee-vouchers";
import { assertVoucherAvailableForChapter } from "@/lib/billing/voucher-chapter-uses";
import { buildHostedCheckoutUrl } from "@/lib/zoho/hosted-checkout";
import { resolvePublicAppOrigin } from "@/lib/zoho/public-origin";
import { paymentReturnPathForContext } from "@/lib/billing/payment-return-path";
import { normalizeIndiaPhoneForZoho } from "@/lib/zoho/india-phone";

const createOrderSchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
  voucherCode: z.string().trim().optional(),
  /** When set, charge only remaining seats (new band − current ceiling), not the full band. */
  upgradeMemberBandId: memberBandIdSchema.optional(),
  /** signup = honor purchasableAtSignup; addon = allow PPT after login. */
  purchaseContext: z.enum(["signup", "addon"]).default("signup"),
});

export { ONE_RUPEE_VOUCHERS };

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
  const { chapterId, moduleKeys, voucherCode, upgradeMemberBandId, purchaseContext } =
    parsed.data;

  const [chapter, admin] = await Promise.all([
    prisma.chapter.findUnique({ where: { id: chapterId } }),
    prisma.user.findFirst({
      where: { chapterId, role: "CHAPTER_ADMIN" },
      include: { member: { select: { phone: true } } },
    }),
  ]);

  if (!chapter) {
    return NextResponse.json({ success: false, error: "Chapter not found" }, { status: 404 });
  }
  if (!admin) {
    return NextResponse.json({ success: false, error: "Signup admin not found" }, { status: 404 });
  }

  const settings = await getPlatformSettings();
  const tenureMonths = settings.tenureMonths || DEFAULT_TENURE_MONTHS;

  let seatCount = chapter.seatCeiling ?? 0;
  let totalAmount = 0;
  let activeModules: Array<{
    key: string;
    name: string;
    pricePerMemberPerTenure: any;
    purchasableAtSignup?: boolean;
  }> = [];
  let newSeatCeiling: number | null = null;
  let remainingSeats = 0;
  let isSeatUpgrade = false;
  let effectiveUpgradeBandId: string | null = null;

  if (upgradeMemberBandId) {
    isSeatUpgrade = true;
    const activeMemberCount = await prisma.member.count({
      where: { chapterId, status: "ACTIVE" },
    });
    effectiveUpgradeBandId = resolveSeatUpgradeBandId(
      upgradeMemberBandId,
      activeMemberCount,
    );
    newSeatCeiling = memberBandUpperBound(effectiveUpgradeBandId);
    const oldCeiling = chapter.seatCeiling ?? 0;
    if (newSeatCeiling <= oldCeiling) {
      return NextResponse.json(
        { success: false, error: "Choose a higher member band than your current plan" },
        { status: 400 },
      );
    }
    remainingSeats = newSeatCeiling - oldCeiling;
    seatCount = remainingSeats;

    const monthsRemaining = monthsRemainingUntil(
      chapter.subscriptionRenewalDate,
      new Date(),
      tenureMonths,
    );

    let keysForPricing = moduleKeys;
    if (keysForPricing.length === 0) {
      const activeSubs = await prisma.chapterModuleSubscription.findMany({
        where: { chapterId, status: "ACTIVE" },
        include: { module: { select: { key: true } } },
      });
      keysForPricing = activeSubs.map((s) => s.module.key);
    }

    if (keysForPricing.length === 0) {
      return NextResponse.json(
        { success: false, error: "No active modules to upgrade seats for" },
        { status: 400 },
      );
    }

    activeModules = await prisma.module.findMany({
      where: { key: { in: keysForPricing }, status: "ACTIVE" },
      select: {
        key: true,
        name: true,
        pricePerMemberPerTenure: true,
        purchasableAtSignup: true,
      },
    });

    for (const mod of activeModules) {
      totalAmount += bandUpgradeDelta(
        oldCeiling,
        newSeatCeiling,
        Number(mod.pricePerMemberPerTenure),
        monthsRemaining,
        tenureMonths,
      );
    }
  } else if (moduleKeys.length > 0) {
    activeModules = await prisma.module.findMany({
      where: { key: { in: moduleKeys }, status: "ACTIVE" },
      select: {
        key: true,
        name: true,
        pricePerMemberPerTenure: true,
        purchasableAtSignup: true,
      },
    });

    if (purchaseContext === "signup") {
      const blocked = activeModules.filter((m) => !m.purchasableAtSignup);
      if (blocked.length > 0) {
        return NextResponse.json(
          {
            success: false,
            error: `${blocked.map((m) => m.name).join(", ")} can be purchased after you log in`,
          },
          { status: 400 }
        );
      }
    }

    for (const mod of activeModules) {
      totalAmount += Number(mod.pricePerMemberPerTenure) * seatCount;
    }
  }

  let appliedVoucher: string | null = null;
  let trialTenureMonths: number | null = null;
  let voucherApplicableModules: string[] | null = null;
  let voucherDiscountType: string | null = null;
  let voucherDiscountValue: number | null = null;

  const buildLineItems = () =>
    activeModules.map((m) => ({
      key: m.key,
      totalCost: Number(m.pricePerMemberPerTenure) * seatCount,
    }));

  if (voucherCode) {
    const normalized = voucherCode.trim().toUpperCase();
    const now = new Date();

    // Addon (PPT) purchases must not use trial / ₹1 vouchers unless specifically applicable to PPT.
    if (
      purchaseContext === "addon" &&
      ONE_RUPEE_VOUCHERS.has(normalized) &&
      !ONE_RUPEE_PPT_VOUCHERS.has(normalized)
    ) {
      return NextResponse.json(
        { success: false, error: "Trial vouchers cannot be used when buying add-on modules" },
        { status: 400 }
      );
    }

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

      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: dbVoucher.maxUsesPerChapter,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({ success: false, error: chapterUse.error }, { status: 400 });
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

      if (dbVoucher.applicableModules && dbVoucher.applicableModules.length > 0) {
        const hasEligible = activeModules.some((m) =>
          dbVoucher.applicableModules.includes(m.key)
        );
        if (!hasEligible && !isSeatUpgrade) {
          return NextResponse.json(
            {
              success: false,
              error: `Voucher "${normalized}" is only valid for: ${dbVoucher.applicableModules.join(", ")}`,
            },
            { status: 400 }
          );
        }
      }

      if (
        purchaseContext === "addon" &&
        dbVoucher.trialTenureMonths != null &&
        !(dbVoucher.applicableModules && dbVoucher.applicableModules.includes("ppt"))
      ) {
        return NextResponse.json(
          { success: false, error: "Trial vouchers cannot be used when buying add-on modules" },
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
      voucherApplicableModules =
        dbVoucher.applicableModules && dbVoucher.applicableModules.length > 0
          ? dbVoucher.applicableModules
          : null;
      voucherDiscountType = dbVoucher.discountType;
      voucherDiscountValue = Number(dbVoucher.discountValue);
      if (dbVoucher.trialTenureMonths != null && dbVoucher.trialTenureMonths > 0) {
        trialTenureMonths = dbVoucher.trialTenureMonths;
        if (!voucherApplicableModules) {
          voucherApplicableModules = [...DEFAULT_TRIAL_APPLICABLE_MODULES];
        }
      }
      const val = Number(dbVoucher.discountValue);
      if (isSeatUpgrade) {
        // Seat upgrades keep legacy whole-cart voucher math (prorated line items differ).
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
            formulaTarget: (dbVoucher.formulaTarget as "DISCOUNT" | "FINAL_PRICE") || "DISCOUNT",
          });
          if (!formulaRes.valid) {
            return NextResponse.json(
              { success: false, error: `Voucher formula error: ${formulaRes.error}` },
              { status: 400 }
            );
          }
          totalAmount = formulaRes.finalPrice;
        }
      } else if (dbVoucher.discountType === "FIXED_TOTAL") {
        totalAmount = computeVoucherCartTotal({
          lineItems: buildLineItems(),
          discountType: "FIXED_TOTAL",
          discountValue: val,
          applicableModules: voucherApplicableModules,
        }).effectiveTotal;
      } else if (dbVoucher.discountType === "PERCENTAGE") {
        totalAmount = computeVoucherCartTotal({
          lineItems: buildLineItems(),
          discountType: "PERCENTAGE",
          discountValue: val,
          maxDiscountCap:
            dbVoucher.maxDiscountCap !== null ? Number(dbVoucher.maxDiscountCap) : null,
          applicableModules: voucherApplicableModules,
        }).effectiveTotal;
      } else if (dbVoucher.discountType === "FLAT_DISCOUNT") {
        totalAmount = computeVoucherCartTotal({
          lineItems: buildLineItems(),
          discountType: "FLAT_DISCOUNT",
          discountValue: val,
          applicableModules: voucherApplicableModules,
        }).effectiveTotal;
      } else if (dbVoucher.discountType === "CUSTOM_FORMULA") {
        const { eligibleTotal } = computeVoucherCartTotal({
          lineItems: buildLineItems(),
          discountType: "FIXED_TOTAL",
          discountValue: 0,
          applicableModules: voucherApplicableModules,
        });
        const formulaRes = evaluateVoucherFormula(dbVoucher.customFormula || "", {
          cartTotal: eligibleTotal > 0 ? eligibleTotal : totalAmount,
          moduleCount: activeModules.length,
          formulaTarget: (dbVoucher.formulaTarget as "DISCOUNT" | "FINAL_PRICE") || "DISCOUNT",
        });
        if (!formulaRes.valid) {
          return NextResponse.json(
            { success: false, error: `Voucher formula error: ${formulaRes.error}` },
            { status: 400 }
          );
        }
        totalAmount = computeVoucherCartTotal({
          lineItems: buildLineItems(),
          discountType: "CUSTOM_FORMULA",
          discountValue: 0,
          applicableModules: voucherApplicableModules,
          customFormulaFinalPrice: formulaRes.finalPrice,
        }).effectiveTotal;
      }
    } else if (ONE_RUPEE_PPT_VOUCHERS.has(normalized)) {
      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: 1,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({ success: false, error: chapterUse.error }, { status: 400 });
      }
      appliedVoucher = normalized;
      trialTenureMonths = 1;
      voucherApplicableModules = ["traffic-lights", "ppt"];
      voucherDiscountType = "FIXED_TOTAL";
      voucherDiscountValue = 1;
      if (activeModules.length > 0 || isSeatUpgrade) {
        totalAmount = isSeatUpgrade
          ? 1
          : computeVoucherCartTotal({
              lineItems: buildLineItems(),
              discountType: "FIXED_TOTAL",
              discountValue: 1,
              applicableModules: voucherApplicableModules,
            }).effectiveTotal;
      }
    } else if (ONE_RUPEE_VOUCHERS.has(normalized)) {
      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: 1,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({ success: false, error: chapterUse.error }, { status: 400 });
      }
      appliedVoucher = normalized;
      // Hardcoded ₹1 codes imply a 1-month Traffic Lights trial.
      trialTenureMonths = 1;
      voucherApplicableModules = [...DEFAULT_TRIAL_APPLICABLE_MODULES];
      voucherDiscountType = "FIXED_TOTAL";
      voucherDiscountValue = 1;
      if (activeModules.length > 0 || isSeatUpgrade) {
        totalAmount = isSeatUpgrade
          ? 1
          : computeVoucherCartTotal({
              lineItems: buildLineItems(),
              discountType: "FIXED_TOTAL",
              discountValue: 1,
              applicableModules: voucherApplicableModules,
            }).effectiveTotal;
      }
    } else {
      return NextResponse.json(
        { success: false, error: `Invalid voucher code "${voucherCode}".` },
        { status: 400 }
      );
    }
  }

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

  const referenceId = "ORD-" + crypto.randomBytes(8).toString("hex").toUpperCase();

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
          remainingSeats,
          isSeatUpgrade,
          upgradeMemberBandId: effectiveUpgradeBandId,
          newSeatCeiling,
          appliedVoucher,
          trialTenureMonths,
          voucherApplicableModules,
          voucherDiscountType,
          voucherDiscountValue,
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

  const publicOrigin = resolvePublicAppOrigin(request);
  const paymentDescription = isSeatUpgrade
    ? `Seat upgrade - ${chapter.name}`
    : `Chapter modules - ${chapter.name}`;
  const returnBase = `${publicOrigin}/onboarding/payment/return`;
  const paymentReturnPath = paymentReturnPathForContext(purchaseContext, chapter.slug);
  const customerPhone = normalizeIndiaPhoneForZoho(admin.member?.phone ?? null);

  try {
    const sessionResult = await zohoClient.createPaymentSession({
      accountId,
      amount: totalAmount,
      currency: "INR",
      description: paymentDescription,
      referenceNumber: referenceId,
      invoiceNumber: referenceId,
      maxRetryCount: 3,
      metaData: [
        { key: "reference_id", value: referenceId },
        { key: "chapter_id", value: chapterId },
        { key: "email", value: admin.email },
      ],
      hostedCheckout: {
        allowed_payment_methods: ["card", "upi", "net_banking"],
        hosted_checkout_parameters: {
          name: `${admin.firstName} ${admin.lastName}`.trim() || chapter.name,
          email: admin.email,
          ...(customerPhone
            ? { phone_country_code: "IN", phone: customerPhone }
            : {}),
          description: paymentDescription,
          success_url: `${returnBase}?outcome=success`,
          failure_url: `${returnBase}?outcome=failure`,
          udf1: referenceId,
          udf2: chapterId,
          udf3: purchaseContext,
          udf4: paymentReturnPath,
          udf5: chapter.slug,
        },
      },
    });

    const paymentsSessionId = sessionResult.paymentsSessionId;
    const apiKey =
      process.env.NEXT_PUBLIC_ZOHO_API_KEY || process.env.ZOHO_API_KEY || "";

    if (!apiKey) {
      console.error("[create_order] Missing ZOHO API key for checkout widget fallback");
    }

    await prisma.pendingCheckout.update({
      where: { referenceId },
      data: { paymentsSessionId },
    });

    const hostedCheckoutUrl = sessionResult.accessKey
      ? buildHostedCheckoutUrl(sessionResult.accessKey)
      : null;

    return NextResponse.json({
      success: true,
      data: {
        bypassPayment: false,
        payments_session_id: paymentsSessionId,
        reference_id: referenceId,
        total_amount: totalAmount,
        session_amount: sessionResult.sessionAmount,
        applied_voucher: appliedVoucher,
        currency: "INR",
        account_id: accountId,
        is_seat_upgrade: isSeatUpgrade,
        remaining_seats: remainingSeats,
        new_seat_ceiling: newSeatCeiling,
        hosted_checkout_url: hostedCheckoutUrl,
        api_key: apiKey || undefined,
        zoho_test_mode: process.env.NEXT_PUBLIC_ZOHO_TEST_MODE === "true",
      },
    });
  } catch (gatewayErr: any) {
    console.error("[create_order] Zoho Payment Session creation failed:", gatewayErr);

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
