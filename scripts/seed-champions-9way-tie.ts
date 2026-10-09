/**
 * Seed a 9-way tie in "Most Visitors" for staging verification (Task L08).
 *
 * Usage:
 *   npx ts-node -O '{"module":"commonjs"}' scripts/seed-champions-9way-tie.ts [chapterSlug]
 */

import { prisma } from "../src/lib/prisma";
import { previousCalendarMonth } from "../src/lib/ppt/rules/previous-calendar-month";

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

  const reportMonth = previousCalendarMonth();

  console.log(`Seeding 9-way tie for chapter "${chapter.name}" (${chapterSlug}) in month ${reportMonth}...`);

  for (let i = 0; i < 9; i++) {
    const member = chapter.members[i];
    const existing = await prisma.rawActivityData.findFirst({
      where: {
        chapterId: chapter.id,
        memberId: member.id,
        reportType: "MONTHLY",
        reportMonth,
      },
    });

    if (existing) {
      await prisma.rawActivityData.update({
        where: { id: existing.id },
        data: {
          visitorsInvited: 10,
          referralsGiven: 1,
          oneToOnes: 1,
          tyfcbValue: 1000,
          importedAt: new Date(),
        },
      });
    } else {
      await prisma.rawActivityData.create({
        data: {
          chapterId: chapter.id,
          memberId: member.id,
          reportType: "MONTHLY",
          reportMonth,
          visitorsInvited: 10,
          referralsGiven: 1,
          referralsReceived: 0,
          oneToOnes: 1,
          tyfcbValue: 1000,
          attendanceRate: 100,
          attendanceCount: 4,
          totalMeetings: 4,
          weeksInPeriod: 4,
          ceus: 0,
          sponsorships: 0,
          source: "MANUAL",
          importedBy: "seed",
          importedAt: new Date(),
        },
      });
    }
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
