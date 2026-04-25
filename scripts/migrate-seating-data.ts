// scripts/migrate-seating-data.ts
// Copies the existing flat SeatingArrangement rows into a single
// PUBLISHED SeatingOrder + SeatingAssignment rows per chapter.
// Idempotent: skips if a PUBLISHED order already exists for the chapter.
// Run once, post-migration: `npx ts-node scripts/migrate-seating-data.ts`

import { PrismaClient } from "@prisma/client";
import { shouldSkipMigration } from "../src/lib/seating/migration-guard";

const prisma = new PrismaClient();

async function main() {
  const chapters = await prisma.chapter.findMany({
    select: { id: true, name: true },
  });

  for (const chapter of chapters) {
    const existing = await prisma.seatingOrder.findFirst({
      where: { chapterId: chapter.id, status: "PUBLISHED" },
    });
    if (shouldSkipMigration(existing)) {
      console.log(
        `[skip] ${chapter.name}: already has a published SeatingOrder`
      );
      continue;
    }

    const oldSeats = await prisma.seatingArrangement.findMany({
      where: { chapterId: chapter.id },
      orderBy: { seat: "asc" },
    });
    if (oldSeats.length === 0) {
      console.log(
        `[skip] ${chapter.name}: no legacy SeatingArrangement rows`
      );
      continue;
    }

    const members = await prisma.member.findMany({
      where: { chapterId: chapter.id },
      select: { id: true, firstName: true, lastName: true },
    });
    const normalize = (s: string) =>
      s
        .trim()
        .replace(/\./g, " ")
        .replace(/\s+/g, " ")
        .toLowerCase();
    const nameMap = new Map(
      members.map((m) => [normalize(`${m.firstName} ${m.lastName}`), m.id])
    );

    let matched = 0,
      unmatched = 0;
    await prisma.$transaction(async (tx) => {
      const order = await tx.seatingOrder.create({
        data: {
          chapterId: chapter.id,
          status: "PUBLISHED",
          monthLabel: "Migrated from CSV",
          publishedAt: new Date(),
        },
      });

      for (const row of oldSeats) {
        const memberId = nameMap.get(normalize(row.memberName));
        await tx.seatingAssignment.create({
          data: {
            orderId: order.id,
            seatNumber: row.seat,
            assignmentType: memberId ? "FREE" : "EMPTY",
            memberId: memberId ?? null,
            isVisitorAnchor: row.memberName.toLowerCase().includes("visitor"),
          },
        });
        memberId ? matched++ : unmatched++;
      }
    });
    console.log(
      `[ok] ${chapter.name}: ${matched} matched, ${unmatched} unmatched (kept as EMPTY/visitor)`
    );
  }

  for (const chapter of chapters) {
    await prisma.seatingLayoutDefaults.upsert({
      where: { chapterId: chapter.id },
      create: { chapterId: chapter.id },
      update: {},
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
