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
        profile: {
          select: {
            memberPhotoUrl: true,
            companyLogoUrl: true,
            companyName: true,
            presentingCategory: true,
            bniCategory: true,
            productServiceVideo: true,
          },
        },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    // Try to order by seating arrangement from DB
    let names: string[];
    let usedSeatingOrder = false;

    const seatingRows = await prisma.seatingArrangement.findMany({
      where: { chapterId: "default" },
      orderBy: { seat: "asc" },
      select: { memberName: true },
    });

    if (seatingRows.length > 0) {
      const seatNames = seatingRows.map((r) => r.memberName);
      const memberNameMap = new Map(
        members.map((m) => [`${m.firstName} ${m.lastName}`.trim().toLowerCase(), `${m.firstName} ${m.lastName}`.trim()])
      );

      const ordered: string[] = [];
      const matched = new Set<string>();
      for (const seatName of seatNames) {
        const dbName = memberNameMap.get(seatName.toLowerCase());
        if (dbName && !matched.has(dbName)) {
          ordered.push(dbName);
          matched.add(dbName);
        }
      }
      // Append members not in seating file
      for (const m of members) {
        const fn = `${m.firstName} ${m.lastName}`.trim();
        if (!matched.has(fn)) ordered.push(fn);
      }
      names = ordered;
      usedSeatingOrder = true;
    } else {
      names = members.map((m) => `${m.firstName} ${m.lastName}`.trim()).filter(Boolean);
    }

    return NextResponse.json({ names, members, usedSeatingOrder });
  } catch (e) {
    return NextResponse.json({ names: [], members: [], error: String(e) }, { status: 500 });
  }
}
