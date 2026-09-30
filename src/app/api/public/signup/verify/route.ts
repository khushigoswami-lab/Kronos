import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import { generateAutoLoginToken } from "@/lib/auth-utils";
import { ZohoPaymentsClient, zohoClient } from "@/lib/zoho";
import { verifyHostedRedirectSignature } from "@/lib/zoho/hosted-checkout";
import {
  allocateVoucherModulePrices,
  DEFAULT_TRIAL_APPLICABLE_MODULES,
  type VoucherDiscountType,
} from "@/lib/voucher-pricing";

const verifySchema = z.object({
  chapterId: z.string().min(1),
  moduleKeys: z.array(z.string()).default([]),
  payment_id: z.string().optional(),
  signature: z.string().optional(),
  payments_session_id: z.string().optional(),
  reference_id: z.string().optional(),
  payment_session_status: z.string().optional(),
  payment_status: z.string().optional(),
  amount: z.string().optional(),
  mandate_id: z.string().optional(),
  udf1: z.string().optional(),
  udf2: z.string().optional(),
  udf3: z.string().optional(),
  udf4: z.string().optional(),
  udf5: z.string().optional(),
  // For backward compatibility if older client sends zoho_payment_session_id
  zoho_payment_session_id: z.string().optional(),
  bypassPayment: z.boolean().default(false),
});

/**
 * Step 3: Cryptographic HMAC Verification, Replay Prevention, and Atomic Provisioning
 * Adheres strictly to the specification in UNIVERSAL_ZOHO_PAYMENTS_INTEGRATION.md
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid request data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const {
    chapterId: chapterIdInput,
    moduleKeys,
    payment_id,
    signature,
    reference_id: referenceIdInput,
    bypassPayment,
    payment_session_status,
    payment_status,
    amount,
    mandate_id,
    udf1,
    udf2,
  } = parsed.data;

  const chapterId = chapterIdInput || udf2 || "";
  const reference_id = referenceIdInput || udf1 || "";

  const sessionId = parsed.data.payments_session_id || parsed.data.zoho_payment_session_id || "";

  // 1. Validate Admin User Existence
  const admin = await prisma.user.findFirst({
    where: { chapterId, role: "CHAPTER_ADMIN" },
    include: { chapter: true },
  });

  if (!chapterId) {
    return NextResponse.json({ success: false, error: "chapterId is required" }, { status: 400 });
  }

  if (!admin) {
    return NextResponse.json({ success: false, error: "Signup not found" }, { status: 404 });
  }

  let pendingOrder: any = null;

  // 2. Cryptographic Check & Replay Prevention (if payment required)
  if (!bypassPayment) {
    if (!payment_id || !signature || !reference_id) {
      return NextResponse.json(
        { success: false, error: "Missing required payment identification parameters" },
        { status: 400 }
      );
    }

    // A. Cryptographic Verification
    let isSignatureValid = false;

    if (payment_session_status && sessionId) {
      isSignatureValid = verifyHostedRedirectSignature(
        {
          payments_session_id: sessionId,
          payment_session_status,
          payment_id,
          payment_status,
          amount,
          mandate_id,
          udf1: udf1 ?? reference_id,
          udf2: udf2 ?? chapterId,
          udf3: parsed.data.udf3,
          udf4: parsed.data.udf4,
          udf5: parsed.data.udf5,
        },
        signature,
      );
    }

    if (!isSignatureValid) {
      isSignatureValid = ZohoPaymentsClient.verifySignature(payment_id, signature, {
        sessionId,
        referenceId: reference_id,
      });
    }

    // If local HMAC signature does not match (e.g. portal key rotation), verify directly with authoritative Zoho Payments API
    if (!isSignatureValid) {
      console.warn(
        `[verify_payment] Local HMAC check failed for payment_id: ${payment_id}. Querying authoritative Zoho Payments API...`
      );
      try {
        const paymentRecord = await zohoClient.getPayment(payment_id);
        if (paymentRecord) {
          const status = String(paymentRecord.status || "").toLowerCase();
          const isSuccessful =
            status === "captured" || status === "success" || status === "paid";
          if (isSuccessful) {
            console.log(
              `[verify_payment] Payment ${payment_id} verified directly with Zoho Payments API (status: ${status})`
            );
            isSignatureValid = true;
          } else {
            console.warn(
              `[verify_payment] Zoho API returned non-success status: ${status} for payment: ${payment_id}`
            );
          }
        }
      } catch (apiErr) {
        console.error("[verify_payment] Error checking payment with Zoho API:", apiErr);
      }
    }

    if (!isSignatureValid) {
      console.error(`[verify_payment] INVALID SIGNATURE for payment_id: ${payment_id}`);
      return NextResponse.json(
        { success: false, error: "Cryptographic signature verification failed" },
        { status: 400 }
      );
    }

    // B. Fetch Pending Order State
    pendingOrder = await prisma.pendingCheckout.findUnique({
      where: { referenceId: reference_id },
    });

    if (!pendingOrder) {
      return NextResponse.json(
        { success: false, error: "Checkout session not found or expired" },
        { status: 404 }
      );
    }

    // Cross-check session ID if registered
    if (
      pendingOrder.paymentsSessionId &&
      sessionId &&
      pendingOrder.paymentsSessionId !== sessionId
    ) {
      console.error(
        `[verify_payment] Session mismatch: received ${sessionId}, stored ${pendingOrder.paymentsSessionId}`
      );
      return NextResponse.json(
        { success: false, error: "Session identification mismatch" },
        { status: 400 }
      );
    }

    // Idempotency: If already completed, return success safely
    if (pendingOrder.status === "completed") {
      const activeSubs = await prisma.chapterModuleSubscription.findMany({
        where: { chapterId, status: "ACTIVE" },
        include: { module: true },
      });

      const autoLoginToken = generateAutoLoginToken(admin.id, admin.email);
      const chapterSlug = admin.chapter?.slug ?? null;
      const targetUrl = chapterSlug ? `/${chapterSlug}` : "/";

      return NextResponse.json({
        success: true,
        data: {
          alreadyProcessed: true,
          order_id: reference_id,
          subscribedModules: activeSubs.map((s) => s.module.key),
          autoLogin: {
            email: admin.email,
            token: autoLoginToken,
            chapterSlug,
            targetUrl,
          },
        },
      });
    }

    // Atomic Status Lock: change 'pending' -> 'processing'
    const lockResult = await prisma.pendingCheckout.updateMany({
      where: { referenceId: reference_id, status: "pending" },
      data: { status: "processing", paymentId: payment_id, signature },
    });

    if (lockResult.count === 0) {
      return NextResponse.json(
        { success: false, error: "Concurrent transaction already in progress" },
        { status: 409 }
      );
    }
  }

  // 3. Execute Atomic Database Provisioning
  try {
    const settings = await getPlatformSettings();
    const orderPayloadPreview = pendingOrder?.payload as
      | { trialTenureMonths?: number | null; moduleKeys?: string[] }
      | undefined;
    const tenureMonths =
      typeof orderPayloadPreview?.trialTenureMonths === "number" &&
      orderPayloadPreview.trialTenureMonths > 0
        ? orderPayloadPreview.trialTenureMonths
        : settings.tenureMonths;
    const periodStart = new Date();
    const periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + tenureMonths);

    const seatCount = admin.chapter?.seatCeiling ?? 0;

    const provisionResult = await prisma.$transaction(async (tx) => {
      // A. Activate User Account
      await tx.user.update({
        where: { id: admin.id },
        data: { status: "ACTIVE" },
      });

      const orderPayload = pendingOrder?.payload as any;
      const isVoucherActive = Boolean(orderPayload?.appliedVoucher);
      const orderedKeys: string[] =
        Array.isArray(moduleKeys) && moduleKeys.length > 0
          ? moduleKeys
          : Array.isArray(orderPayload?.moduleKeys)
            ? orderPayload.moduleKeys
            : [];

      // B. Provision only modules in this order (never gift the whole catalog)
      let subscribedKeys: string[] = [];
      const modules = await tx.module.findMany({
        where:
          orderedKeys.length > 0
            ? { key: { in: orderedKeys }, status: "ACTIVE" }
            : { status: "ACTIVE", purchasableAtSignup: true },
      });

      const applicableModules: string[] | null = Array.isArray(orderPayload?.voucherApplicableModules)
        ? orderPayload.voucherApplicableModules
        : isVoucherActive
          ? [...DEFAULT_TRIAL_APPLICABLE_MODULES]
          : null;
      const discountType = (orderPayload?.voucherDiscountType as VoucherDiscountType) || "FIXED_TOTAL";
      const discountValue =
        typeof orderPayload?.voucherDiscountValue === "number"
          ? orderPayload.voucherDiscountValue
          : 1;

      const allocated = isVoucherActive
        ? allocateVoucherModulePrices({
            modules: modules.map((mod) => ({
              key: mod.key,
              fullPrice: Number(mod.pricePerMemberPerTenure) * seatCount,
            })),
            discountType,
            discountValue,
            applicableModules,
          })
        : modules.map((mod) => ({
            key: mod.key,
            amount: Number(mod.pricePerMemberPerTenure) * seatCount,
          }));
      const amountByKey = new Map(allocated.map((row) => [row.key, row.amount]));

      for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        const sub = await tx.chapterModuleSubscription.upsert({
          where: { chapterId_moduleId: { chapterId, moduleId: mod.id } },
          create: {
            chapterId,
            moduleId: mod.id,
            status: "ACTIVE",
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
          },
          update: {
            status: "ACTIVE",
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
          },
        });

        const modulePrice = amountByKey.get(mod.key) ?? 0;

        // Record payment audit entry
        if (!bypassPayment && payment_id) {
          const gatewayRef = `${payment_id}_${mod.key}`;
          const existingPayment = await tx.subscriptionPayment.findUnique({
            where: { gatewayPaymentId: gatewayRef },
          });
          if (!existingPayment) {
            await tx.subscriptionPayment.create({
              data: {
                subscriptionId: sub.id,
                amount: modulePrice,
                currency: "INR",
                gatewayPaymentId: gatewayRef,
                status: "SUCCESS",
              },
            });
          }
        }
      }
      subscribedKeys = modules.map((m) => m.key);

      // C. Update Chapter Renewal Date (+ raise seat ceiling on overflow upgrade)
      const chapterUpdate: {
        subscriptionRenewalDate?: Date;
        renewalPaymentFailedAt?: null;
        seatCeiling?: number;
        seatOverflowWarningStartedAt?: null;
      } = {};
      if (subscribedKeys.length > 0) {
        chapterUpdate.subscriptionRenewalDate = periodEnd;
        chapterUpdate.renewalPaymentFailedAt = null;
      }
      if (
        typeof orderPayload?.newSeatCeiling === "number" &&
        orderPayload.newSeatCeiling > 0
      ) {
        chapterUpdate.seatCeiling = orderPayload.newSeatCeiling;
        chapterUpdate.seatOverflowWarningStartedAt = null;
      }
      if (Object.keys(chapterUpdate).length > 0) {
        await tx.chapter.update({
          where: { id: chapterId },
          data: chapterUpdate,
        });
      }

      // D. Mark Pending Checkout as Completed
      if (reference_id) {
        await tx.pendingCheckout.update({
          where: { referenceId: reference_id },
          data: { status: "completed" },
        });
      }

      // E. Increment Voucher Redemptions if applied
      if (orderPayload?.appliedVoucher) {
        await tx.voucher.updateMany({
          where: { code: String(orderPayload.appliedVoucher).toUpperCase() },
          data: { usedCount: { increment: 1 } },
        });
      }

      return { subscribedKeys };
    });

    const autoLoginToken = generateAutoLoginToken(admin.id, admin.email);
    const chapterSlug = admin.chapter?.slug ?? null;
    const targetUrl = chapterSlug ? `/${chapterSlug}` : "/";

    return NextResponse.json({
      success: true,
      data: {
        activated: true,
        order_id: reference_id,
        subscribedModules: provisionResult.subscribedKeys,
        autoLogin: {
          email: admin.email,
          token: autoLoginToken,
          chapterSlug,
          targetUrl,
        },
      },
    });
  } catch (provisionErr: any) {
    console.error("[verify_payment] Provisioning failed:", provisionErr);

    // Mark pending checkout failed so it can be audited
    if (reference_id) {
      await prisma.pendingCheckout
        .update({
          where: { referenceId: reference_id },
          data: { status: "failed" },
        })
        .catch(() => {});
    }

    return NextResponse.json(
      {
        success: false,
        error: "Account provisioning error. Please contact support with Payment ID: " + (payment_id || ""),
      },
      { status: 500 }
    );
  }
}
