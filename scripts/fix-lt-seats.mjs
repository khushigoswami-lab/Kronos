/**
 * Script to update the seating layout defaults to set ltSeats = 3
 * Run with: node --env-file=.env scripts/fix-lt-seats.mjs
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const chapters = await prisma.chapter.findMany({
    select: { id: true, name: true },
  });

  console.log("Chapters found:");
  for (const ch of chapters) {
    const layout = await prisma.seatingLayoutDefaults.findUnique({
      where: { chapterId: ch.id },
    });
    console.log(`  ${ch.name} (${ch.id}): ltSeats = ${layout?.ltSeats ?? "default(3)"}`);
  }

  // Update ALL chapters that have ltSeats != 3 (or no layout row yet)
  for (const ch of chapters) {
    const updated = await prisma.seatingLayoutDefaults.upsert({
      where: { chapterId: ch.id },
      update: { ltSeats: 3 },
      create: {
        chapterId: ch.id,
        ltSeats: 3,
        innerPerSide: 26,
        middlePerSide: 0,
        outerPerSide: 27,
      },
    });
    console.log(`✅ Updated ${ch.name}: ltSeats = ${updated.ltSeats}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
