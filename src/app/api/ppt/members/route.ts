import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/** Normalize a name for matching: dots→spaces, collapse whitespace, lowercase */
function normalizeName(name: string): string {
  return name.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
}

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
            photoCropX: true,
            photoCropY: true,
            photoCropZoom: true,
            companyLogoUrl: true,
            companyName: true,
            presentingCategory: true,
            bniCategory: true,
            productServiceVideo: true,
            productPhotos: true,
            displayFirstName: true,
            displayLastName: true,
            dateOfBirth: true,
          },
        },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    // Try to order by seating arrangement from DB
    let names: string[];
    let usedSeatingOrder = false;
    const unmatchedSeats: string[] = [];

    const seatingRows = await prisma.seatingArrangement.findMany({
      where: { chapterId: "default" },
      orderBy: { seat: "asc" },
      select: { memberName: true },
    });

    if (seatingRows.length > 0) {
      const seatNames = seatingRows.map((r) => r.memberName);

      // Build normalized → canonical name map
      const memberNameMap = new Map(
        members.map((m) => {
          const canonical = `${m.firstName} ${m.lastName}`.trim();
          return [normalizeName(canonical), canonical];
        })
      );

      const ordered: string[] = [];
      const matched = new Set<string>();

      for (const seatName of seatNames) {
        const dbName = memberNameMap.get(normalizeName(seatName));
        if (dbName && !matched.has(dbName)) {
          ordered.push(dbName);
          matched.add(dbName);
        } else if (!dbName) {
          unmatchedSeats.push(seatName);
        }
      }
      // Append members not found in seating file (at end, alphabetically)
      for (const m of members) {
        const fn = `${m.firstName} ${m.lastName}`.trim();
        if (!matched.has(fn)) ordered.push(fn);
      }
      names = ordered;
      usedSeatingOrder = true;
    } else {
      names = members.map((m) => `${m.firstName} ${m.lastName}`.trim()).filter(Boolean);
    }

    return NextResponse.json({ names, members, usedSeatingOrder, unmatchedSeats });
  } catch (e) {
    return NextResponse.json({ names: [], members: [], unmatchedSeats: [], error: String(e) }, { status: 500 });
  }
}
