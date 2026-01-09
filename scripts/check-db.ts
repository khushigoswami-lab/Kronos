import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function check() {
  console.log("Checking database...");

  const chapters = await prisma.chapter.findMany();
  console.log(`\nChapters: ${chapters.length}`);
  for (const c of chapters) {
    console.log(`  - ${c.name} (${c.id})`);
  }

  const members = await prisma.member.count();
  console.log(`\nMembers: ${members}`);

  const users = await prisma.user.count();
  console.log(`\nUsers: ${users}`);

  const activityData = await prisma.rawActivityData.count();
  console.log(`\nActivity Data Records: ${activityData}`);

  const scores = await prisma.monthlyScore.count();
  console.log(`\nMonthly Scores: ${scores}`);

  await prisma.$disconnect();
}

check().catch(async (err) => {
  console.error("Error:", err);
  await prisma.$disconnect();
});
