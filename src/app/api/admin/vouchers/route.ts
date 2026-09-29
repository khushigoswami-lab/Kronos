import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateFormulaSyntax } from "@/lib/voucher-formula";

const createVoucherSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Code must be at least 2 characters")
    .max(30, "Code cannot exceed 30 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Code must be alphanumeric and may include underscores or dashes"),
  description: z.string().trim().max(255).optional().nullable(),
  discountType: z.enum(["FIXED_TOTAL", "PERCENTAGE", "FLAT_DISCOUNT", "CUSTOM_FORMULA"]).default("FIXED_TOTAL"),
  discountValue: z.coerce.number().positive("Discount value must be greater than 0").default(1),
  customFormula: z.string().trim().max(500).optional().nullable(),
  formulaTarget: z.enum(["DISCOUNT", "FINAL_PRICE"]).default("DISCOUNT"),
  isActive: z.boolean().default(true),
  minOrderValue: z.coerce.number().positive().optional().nullable(),
  maxDiscountCap: z.coerce.number().positive().optional().nullable(),
  minModuleCount: z.coerce.number().int().positive().optional().nullable(),
  applicableModules: z.array(z.string().trim()).default([]),
  applicableChapters: z.array(z.string().trim()).default([]),
  maxUsesPerChapter: z.coerce.number().int().positive().optional().nullable(),
  maxUses: z.coerce.number().int().positive().optional().nullable(),
  trialTenureMonths: z.coerce.number().int().positive().max(12).optional().nullable(),
  validFrom: z.string().datetime().optional().nullable(),
  validUntil: z.string().datetime().optional().nullable(),
});

// GET /api/admin/vouchers - List all vouchers (Superadmin only)
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim().toUpperCase();
  const status = searchParams.get("status"); // "active" | "inactive" | null

  const where: any = {};
  if (search) {
    where.OR = [
      { code: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  if (status === "active") {
    where.isActive = true;
  } else if (status === "inactive") {
    where.isActive = false;
  }

  const vouchers = await prisma.voucher.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    success: true,
    data: vouchers.map((v) => ({
      ...v,
      discountValue: Number(v.discountValue),
      minOrderValue: v.minOrderValue ? Number(v.minOrderValue) : null,
      maxDiscountCap: v.maxDiscountCap ? Number(v.maxDiscountCap) : null,
    })),
  });
}

// POST /api/admin/vouchers - Create a new voucher (Superadmin only)
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = createVoucherSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const {
    code,
    description,
    discountType,
    discountValue,
    customFormula,
    formulaTarget,
    isActive,
    minOrderValue,
    maxDiscountCap,
    minModuleCount,
    applicableModules,
    applicableChapters,
    maxUsesPerChapter,
    maxUses,
    trialTenureMonths,
    validFrom,
    validUntil,
  } = parsed.data;
  const normalizedCode = code.toUpperCase();

  // Validate percentage discount range
  if (discountType === "PERCENTAGE" && (discountValue <= 0 || discountValue > 100)) {
    return NextResponse.json(
      { error: "Percentage discount must be between 1% and 100%" },
      { status: 400 }
    );
  }

  // Validate custom formula
  if (discountType === "CUSTOM_FORMULA") {
    if (!customFormula || !customFormula.trim()) {
      return NextResponse.json(
        { error: "A formula expression is required when choosing Custom Formula" },
        { status: 400 }
      );
    }
    const syntaxCheck = validateFormulaSyntax(customFormula);
    if (!syntaxCheck.valid) {
      return NextResponse.json(
        { error: `Invalid formula syntax: ${syntaxCheck.error}` },
        { status: 400 }
      );
    }
  }

  // Check code uniqueness
  const existing = await prisma.voucher.findUnique({
    where: { code: normalizedCode },
  });
  if (existing) {
    return NextResponse.json(
      { error: `Voucher code "${normalizedCode}" already exists` },
      { status: 409 }
    );
  }

  const voucher = await prisma.voucher.create({
    data: {
      code: normalizedCode,
      description: description || null,
      discountType,
      discountValue,
      customFormula: discountType === "CUSTOM_FORMULA" ? customFormula : null,
      formulaTarget: discountType === "CUSTOM_FORMULA" ? formulaTarget : "DISCOUNT",
      isActive: isActive ?? true,
      minOrderValue: minOrderValue || null,
      maxDiscountCap: maxDiscountCap || null,
      minModuleCount: minModuleCount || null,
      applicableModules: applicableModules || [],
      applicableChapters: applicableChapters || [],
      maxUsesPerChapter: maxUsesPerChapter !== undefined ? maxUsesPerChapter : 1,
      maxUses: maxUses || null,
      trialTenureMonths: trialTenureMonths || null,
      validFrom: validFrom ? new Date(validFrom) : null,
      validUntil: validUntil ? new Date(validUntil) : null,
      createdBy: session.user.id,
    },
  });

  return NextResponse.json({
    success: true,
    data: {
      ...voucher,
      discountValue: Number(voucher.discountValue),
      minOrderValue: voucher.minOrderValue ? Number(voucher.minOrderValue) : null,
      maxDiscountCap: voucher.maxDiscountCap ? Number(voucher.maxDiscountCap) : null,
    },
  });
}
