/**
 * Seed a 9-way tie in "Most Visitors" for staging verification (Task L08).
 *
 * Usage:
 *   npx ts-node -O '{"module":"commonjs"}' scripts/seed-champions-9way-tie.ts [chapterSlug]
 */

import { prisma } from "../src/lib/prisma";
import { previousCalendarMonth } from "../src/lib/date-utils";

async function main() {
  const chapterSlug = process.argv[2] || "kronos";
  const chapter = await prisma.chapter.findUnique({
    where: { slug: chapterSlug },
    include: {
      members: {
        where: { status: "ACTIVE" },
        take: 9,
      },
    },
  });

  if (!chapter) {
    console.error(`Chapter "${chapterSlug}" not found`);
    process.exit(1);
  }

  if (chapter.members.length < 9) {
    console.error(`Chapter "${chapterSlug}" only has ${chapter.members.length} active members; need at least 9`);
    process.exit(1);
  }

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const reportMonth = previousCalendarMonth(currentMonth);

  console.log(`Seeding 9-way tie for chapter "${chapter.name}" (${chapterSlug}) in month ${reportMonth}...`);

  for (let i = 0; i < 9; i++) {
    const member = chapter.members[i];
    await prisma.rawActivityData.upsert({
      where: {
        chapterId_memberId_reportType_reportMonth: {
          chapterId: chapter.id,
          memberId: member.id,
          reportType: "MONTHLY",
          reportMonth,
        },
      },
      update: {
        visitorsInvited: 10,
        referralsGiven: 1,
        oneToOnes: 1,
        tyfcbValue: 1000,
        importedAt: new Date(),
      },
      create: {
        chapterId: chapter.id,
        memberId: member.id,
        reportType: "MONTHLY",
        reportMonth,
        visitorsInvited: 10,
        referralsGiven: 1,
        oneToOnes: 1,
        tyfcbValue: 1000,
        importedAt: new Date(),
      },
    });
    console.log(`  [${i + 1}/9] ${member.firstName} ${member.lastName} -> 10 visitors`);
  }

  console.log(`Successfully seeded 9-way tie for ${reportMonth}. When generating the deck, Most Visitors will render across 2 slides with 5 + 4 distribution!`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
