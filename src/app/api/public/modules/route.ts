import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/public/modules — active module catalog for public display
// (pricing preview on /welcome, informational panel on /onboarding/purchase).
export async function GET() {
  const modules = await prisma.module.findMany({
    where: { status: "ACTIVE" },
    orderBy: { displayOrder: "asc" },
    select: {
      key: true,
      name: true,
      description: true,
      pricePerMemberPerTenure: true,
      currency: true,
    },
  });

  return NextResponse.json({
    data: modules.map((m) => ({
      ...m,
      pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
    })),
  });
}
