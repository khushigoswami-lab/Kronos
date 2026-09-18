import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ONE_RUPEE_VOUCHERS } from "@/app/api/public/signup/create-order/route";

// GET /api/public/vouchers/validate?code=... - Validate a voucher code during checkout
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawCode = searchParams.get("code")?.trim();

  if (!rawCode) {
    return NextResponse.json(
      { valid: false, error: "Please enter a voucher code" },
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
    if (!voucher.isActive) {
      return NextResponse.json({
        valid: false,
        error: `Voucher "${normalized}" is currently disabled`,
      });
    }

    if (voucher.validFrom && now < voucher.validFrom) {
      return NextResponse.json({
        valid: false,
        error: `Voucher "${normalized}" is not active yet`,
      });
    }

    if (voucher.validUntil && now > voucher.validUntil) {
      return NextResponse.json({
        valid: false,
        error: `Voucher "${normalized}" has expired`,
      });
    }

    if (voucher.maxUses !== null && voucher.usedCount >= voucher.maxUses) {
      return NextResponse.json({
        valid: false,
        error: `Voucher "${normalized}" has reached its maximum redemptions`,
      });
    }

    return NextResponse.json({
      valid: true,
      voucher: {
        code: voucher.code,
        discountType: voucher.discountType,
        discountValue: Number(voucher.discountValue),
        description: voucher.description,
      },
    });
  }

  // 2. Fallback to hardcoded 1-Rupee test voucher set
  if (ONE_RUPEE_VOUCHERS.has(normalized)) {
    return NextResponse.json({
      valid: true,
      voucher: {
        code: normalized,
        discountType: "FIXED_TOTAL",
        discountValue: 1,
        description: "Test ₹1 Voucher",
      },
    });
  }

  return NextResponse.json({
    valid: false,
    error: `"${rawCode}" is not a valid voucher code`,
  });
}
