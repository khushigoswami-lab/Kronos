const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const scenario = process.argv[2] || "2";

  // Find the first chapter with an active user
  const user = await prisma.user.findFirst({
    where: { role: "CHAPTER_ADMIN", chapterId: { not: null } },
    include: { chapter: true },
  });

  if (!user || !user.chapter) {
    console.error("No chapter admin found in database.");
    process.exit(1);
  }

  const chapterId = user.chapterId;
  const chapterName = user.chapter.name;

  console.log(`\nConfiguring scenario for chapter: "${chapterName}" (${user.email})`);

  if (scenario === "1") {
    // SCENARIO 1: Normal (Within Capacity / Grace)
    await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        seatCeiling: 30,
        seatOverflowWarningStartedAt: null,
      },
    });
    console.log(`✅ SCENARIO 1 CONFIGURED:`);
    console.log(`   - Plan Limit: 30 seats`);
    console.log(`   - Grace Allowance: Up to 33 members`);
    console.log(`   - Warning started: None (null)`);
    console.log(`   - Result: Normal full access, no header warning, no pay gate.`);
  } else if (scenario === "2") {
    // SCENARIO 2: 7-Day Warning Period (Header Hover & Inline Banner)
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        seatCeiling: 30,
        seatOverflowWarningStartedAt: twoDaysAgo,
      },
    });
    console.log(`✅ SCENARIO 2 CONFIGURED:`);
    console.log(`   - Plan Limit: 30 seats`);
    console.log(`   - Warning started: 2 days ago`);
    console.log(`   - Days Left: ~5 days remaining`);
    console.log(`   - Result: Normal dashboard access + Amber "⚠️ Capacity Warning • 5d left" pill in top Header.`);
    console.log(`   - Hover over the header pill to see the interactive popup!`);
  } else if (scenario === "3") {
    // SCENARIO 3: Hard Lockout (1 Week Elapsed -> Pay Page)
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        seatCeiling: 30,
        seatOverflowWarningStartedAt: eightDaysAgo,
      },
    });
    console.log(`✅ SCENARIO 3 CONFIGURED:`);
    console.log(`   - Plan Limit: 30 seats`);
    console.log(`   - Warning started: 8 days ago (Exceeded 7-day grace period)`);
    console.log(`   - Days Left: 0 days`);
    console.log(`   - Result: Post-login redirect immediately routes to Pay Page (/account/seat-limit).`);
  } else {
    console.log(`Unknown scenario "${scenario}". Choose 1, 2, or 3.`);
  }

  console.log(`\nLog in with:`);
  console.log(`Email: ${user.email}`);
  console.log(`Password: (your standard password or admin123)\n`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
