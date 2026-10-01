import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ONE_RUPEE_VOUCHERS, ONE_RUPEE_PPT_VOUCHERS } from "@/lib/billing/one-rupee-vouchers";
import { assertVoucherAvailableForChapter } from "@/lib/billing/voucher-chapter-uses";
import { evaluateVoucherFormula } from "@/lib/voucher-formula";

// GET /api/public/vouchers/validate?code=... - Validate a voucher code during checkout against configurable rules
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawCode = searchParams.get("code")?.trim();
  const chapterId = searchParams.get("chapterId")?.trim();
  const rawCartTotal = searchParams.get("cartTotal");
  const cartTotal = rawCartTotal !== null && !isNaN(Number(rawCartTotal)) ? Number(rawCartTotal) : null;
  const rawModuleKeys = searchParams.get("moduleKeys")?.trim();
  const selectedModuleKeys = rawModuleKeys ? rawModuleKeys.split(",").map((k) => k.trim()).filter(Boolean) : [];

  if (!rawCode) {
    return NextResponse.json(
      { valid: false, success: false, error: "Please enter a voucher code" },
      { status: 400 }
    );
  }

  const normalized = rawCode.toUpperCase();
  const now = new Date();

  // 1. Look up in database
  const voucher = await prisma.voucher.findUnique({
    where: { code: normalized },
  });

  if (voucher) {
    // Rule: Active status
    if (!voucher.isActive) {
      return NextResponse.json({
        valid: false,
        success: false,
        error: `Voucher "${normalized}" is currently disabled`,
      });
    }

    // Rule: Schedule start date
    if (voucher.validFrom && now < voucher.validFrom) {
      return NextResponse.json({
        valid: false,
        success: false,
        error: `Voucher "${normalized}" is not active yet (valid from ${voucher.validFrom.toLocaleDateString()})`,
      });
    }

    // Rule: Schedule end date
    if (voucher.validUntil && now > voucher.validUntil) {
      return NextResponse.json({
        valid: false,
        success: false,
        error: `Voucher "${normalized}" has expired`,
      });
    }

    // Rule: Global max uses
    if (voucher.maxUses !== null && voucher.usedCount >= voucher.maxUses) {
      return NextResponse.json({
        valid: false,
        success: false,
        error: `Voucher "${normalized}" has reached its maximum redemptions`,
      });
    }

    // Rule: One-time (or N-time) per chapter
    if (chapterId) {
      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: voucher.maxUsesPerChapter,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: chapterUse.error,
        });
      }
    }

    // Rule: Minimum Order Value constraint
    if (voucher.minOrderValue !== null && cartTotal !== null) {
      const minVal = Number(voucher.minOrderValue);
      if (cartTotal < minVal) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: `Minimum order value of ₹${minVal.toLocaleString("en-IN")} required for voucher "${normalized}" (current total: ₹${cartTotal.toLocaleString("en-IN")})`,
        });
      }
    }

    // Rule: Minimum Module Count constraint
    if (voucher.minModuleCount !== null && selectedModuleKeys.length > 0) {
      if (selectedModuleKeys.length < voucher.minModuleCount) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: `Voucher "${normalized}" requires at least ${voucher.minModuleCount} module${voucher.minModuleCount > 1 ? "s" : ""} to be selected`,
        });
      }
    }

    // Rule: Applicable Modules restriction
    if (voucher.applicableModules && voucher.applicableModules.length > 0 && selectedModuleKeys.length > 0) {
      const hasEligibleModule = selectedModuleKeys.some((k) => voucher.applicableModules.includes(k));
      if (!hasEligibleModule) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: `Voucher "${normalized}" is only applicable to selected modules: ${voucher.applicableModules.join(", ")}`,
        });
      }
    }

    // Rule: Applicable Chapters restriction
    if (voucher.applicableChapters && voucher.applicableChapters.length > 0 && chapterId) {
      if (!voucher.applicableChapters.includes(chapterId)) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: `Voucher "${normalized}" is not valid for this chapter`,
        });
      }
    }

    // Rule: Custom Formula Evaluation
    let formulaDiscount = 0;
    let formulaFinalPrice = cartTotal !== null ? cartTotal : 0;
    if (voucher.discountType === "CUSTOM_FORMULA") {
      const formulaRes = evaluateVoucherFormula(voucher.customFormula || "", {
        cartTotal: cartTotal !== null ? cartTotal : 1000,
        moduleCount: selectedModuleKeys.length,
        formulaTarget: (voucher.formulaTarget as any) || "DISCOUNT",
      });
      if (!formulaRes.valid) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: `Voucher formula error: ${formulaRes.error}`,
        });
      }
      formulaDiscount = formulaRes.discountAmount;
      formulaFinalPrice = formulaRes.finalPrice;
    }

    const voucherPayload = {
      code: voucher.code,
      discountType: voucher.discountType,
      discountValue: Number(voucher.discountValue),
      customFormula: voucher.customFormula,
      formulaTarget: voucher.formulaTarget,
      formulaDiscount: voucher.discountType === "CUSTOM_FORMULA" ? formulaDiscount : undefined,
      formulaFinalPrice: voucher.discountType === "CUSTOM_FORMULA" ? formulaFinalPrice : undefined,
      description: voucher.description,
      trialTenureMonths: voucher.trialTenureMonths ?? null,
      minOrderValue: voucher.minOrderValue ? Number(voucher.minOrderValue) : null,
      maxDiscountCap: voucher.maxDiscountCap ? Number(voucher.maxDiscountCap) : null,
      minModuleCount: voucher.minModuleCount,
      applicableModules: voucher.applicableModules,
      applicableChapters: voucher.applicableChapters,
    };

    return NextResponse.json({
      valid: true,
      success: true,
      data: voucherPayload,
      voucher: voucherPayload,
    });
  }

  // 2. Fallback to hardcoded 1-Rupee test voucher set
  if (ONE_RUPEE_PPT_VOUCHERS.has(normalized)) {
    if (chapterId) {
      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: 1,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: chapterUse.error,
        });
      }
    }
    const fallbackPayload = {
      code: normalized,
      discountType: "FIXED_TOTAL" as const,
      discountValue: 1,
      description: "1-month Traffic Lights + Presentation Suite trial for ₹1",
      trialTenureMonths: 1,
      minOrderValue: null,
      maxDiscountCap: null,
      minModuleCount: null,
      applicableModules: ["traffic-lights", "ppt"],
      applicableChapters: [],
    };

    return NextResponse.json({
      valid: true,
      success: true,
      data: fallbackPayload,
      voucher: fallbackPayload,
    });
  }

  if (ONE_RUPEE_VOUCHERS.has(normalized)) {
    if (chapterId) {
      const chapterUse = await assertVoucherAvailableForChapter({
        chapterId,
        code: normalized,
        maxUsesPerChapter: 1,
      });
      if (!chapterUse.ok) {
        return NextResponse.json({
          valid: false,
          success: false,
          error: chapterUse.error,
        });
      }
    }
    const fallbackPayload = {
      code: normalized,
      discountType: "FIXED_TOTAL" as const,
      discountValue: 1,
      description: "1-month Traffic Lights trial for ₹1 (one use per chapter)",
      trialTenureMonths: 1,
      minOrderValue: null,
      maxDiscountCap: null,
      minModuleCount: null,
      applicableModules: ["traffic-lights"],
      applicableChapters: [],
    };

    return NextResponse.json({
      valid: true,
      success: true,
      data: fallbackPayload,
      voucher: fallbackPayload,
    });
  }

  return NextResponse.json({
    valid: false,
    success: false,
    error: `"${rawCode}" is not a valid voucher code`,
  });
}
