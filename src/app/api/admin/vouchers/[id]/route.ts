import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ id: string }> };

const updateVoucherSchema = z.object({
  description: z.string().trim().max(255).optional().nullable(),
  discountType: z.enum(["FIXED_TOTAL", "PERCENTAGE", "FLAT_DISCOUNT"]).optional(),
  discountValue: z.coerce.number().positive("Discount value must be greater than 0").optional(),
  isActive: z.boolean().optional(),
  maxUses: z.coerce.number().int().positive().optional().nullable(),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
});

// GET /api/admin/vouchers/[id] - Single voucher details (Superadmin only)
export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const voucher = await prisma.voucher.findUnique({
    where: { id },
  });

  if (!voucher) {
    return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    data: {
      ...voucher,
      discountValue: Number(voucher.discountValue),
    },
  });
}

// PATCH /api/admin/vouchers/[id] - Update voucher (Superadmin only)
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.voucher.findUnique({
    where: { id },
  });

  if (!existing) {
    return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = updateVoucherSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data: any = {};
  if (parsed.data.description !== undefined) {
    data.description = parsed.data.description || null;
  }
  if (parsed.data.discountType !== undefined) {
    data.discountType = parsed.data.discountType;
  }
  if (parsed.data.discountValue !== undefined) {
    if (parsed.data.discountType === "PERCENTAGE" || (existing.discountType === "PERCENTAGE" && !parsed.data.discountType)) {
      if (parsed.data.discountValue <= 0 || parsed.data.discountValue > 100) {
        return NextResponse.json(
          { error: "Percentage discount must be between 1% and 100%" },
          { status: 400 }
        );
      }
    }
    data.discountValue = parsed.data.discountValue;
  }
  if (parsed.data.isActive !== undefined) {
    data.isActive = parsed.data.isActive;
  }
  if (parsed.data.maxUses !== undefined) {
    data.maxUses = parsed.data.maxUses || null;
  }
  if (parsed.data.validFrom !== undefined) {
    data.validFrom = parsed.data.validFrom ? new Date(parsed.data.validFrom) : null;
  }
  if (parsed.data.validUntil !== undefined) {
    data.validUntil = parsed.data.validUntil ? new Date(parsed.data.validUntil) : null;
  }

  const updated = await prisma.voucher.update({
    where: { id },
    data,
  });

  return NextResponse.json({
    success: true,
    data: {
      ...updated,
      discountValue: Number(updated.discountValue),
    },
  });
}

// DELETE /api/admin/vouchers/[id] - Delete voucher (Superadmin only)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const existing = await prisma.voucher.findUnique({
    where: { id },
  });

  if (!existing) {
    return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
  }

  await prisma.voucher.delete({
    where: { id },
  });

  return NextResponse.json({
    success: true,
    message: `Voucher "${existing.code}" deleted successfully`,
  });
}
