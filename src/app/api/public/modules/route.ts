import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/public/modules — active module catalog for public display
// (pricing preview on /welcome, informational panel on /onboarding/purchase).
// Optional ?chapterId= resolves the chapter's seat ceiling (member-band upper
// bound from signup) so the purchase page can show an estimated cost total
// before any Member rows exist.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const chapterId = searchParams.get("chapterId");

  const [modules, chapter] = await Promise.all([
    prisma.module.findMany({
      where: { status: "ACTIVE" },
      orderBy: { displayOrder: "asc" },
      select: {
        key: true,
        name: true,
        description: true,
        pricePerMemberPerTenure: true,
        currency: true,
        subFeatures: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: { name: true },
        },
      },
    }),
    chapterId
      ? prisma.chapter.findUnique({ where: { id: chapterId }, select: { seatCeiling: true } })
      : Promise.resolve(null),
  ]);

  return NextResponse.json({
    data: modules.map((m) => ({
      ...m,
      pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
      subFeatures: m.subFeatures.map((f) => f.name),
    })),
    chapterSeatCeiling: chapter?.seatCeiling ?? null,
  });
}
