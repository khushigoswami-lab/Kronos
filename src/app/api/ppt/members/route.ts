import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/ppt/members — fetch all active member names, roles, photos for PPT builder
export async function GET() {
  try {
    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        category: true,
        chapterRole: true,
        photoUrl: true,
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    const names = members
      .map((m) => `${m.firstName} ${m.lastName}`.trim())
      .filter(Boolean);

    return NextResponse.json({ names, members });
  } catch (e) {
    return NextResponse.json({ names: [], members: [], error: String(e) }, { status: 500 });
  }
}
