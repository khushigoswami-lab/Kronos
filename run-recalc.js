import { PrismaClient } from '@prisma/client';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const prisma = new PrismaClient();

// Import the calculator directly from the Next.js server build
const calculatorPath = './.next/server/chunks/src_lib_scoring_calculator_ts_a0c9f5f0._.js';

async function recalculate() {
  try {
    console.log('Loading calculator module from Next.js build...');
    const calculatorModule = require(calculatorPath);

    // The module might export as default or named export
    const recalculateAllScores = calculatorModule.recalculateAllScores || calculatorModule.default?.recalculateAllScores;

    if (!recalculateAllScores) {
      console.log('Available exports:', Object.keys(calculatorModule));
      throw new Error('recalculateAllScores function not found in calculator module');
    }

    console.log('Finding Kronos chapter...');
    const chapter = await prisma.chapter.findFirst({
      where: { name: 'Kronos' }
    });

    if (!chapter) {
      console.error('Chapter not found');
      process.exit(1);
    }

    console.log(`Found chapter: ${chapter.name} (${chapter.id})`);
    console.log('Starting recalculation...');

    const result = await recalculateAllScores(chapter.id);

    console.log('\n=== Recalculation Complete ===');
    console.log(`Months processed: ${result.monthsProcessed}`);
    console.log(`Members processed: ${result.membersProcessed}`);

    // Verify sponsor scores
    console.log('\nVerifying sponsor scores...');
    const sponsorScores = await prisma.monthlyScore.findMany({
      where: {
        chapterId: chapter.id,
        sponsorScore: { gt: 0 }
      },
      select: {
        month: true,
        sponsorScore: true,
        sponsorCount: true,
        member: {
          select: { firstName: true, lastName: true }
        }
      },
      orderBy: [
        { month: 'asc' },
        { sponsorScore: 'desc' }
      ],
      take: 20
    });

    console.log(`\nFound ${sponsorScores.length} member-months with sponsor scores:`);
    sponsorScores.forEach(s => {
      console.log(`  ${s.month}: ${s.member.firstName} ${s.member.lastName} - ${s.sponsorCount} sponsors, ${s.sponsorScore} pts`);
    });

    await prisma.$disconnect();
    console.log('\n✓ Recalculation successful!');
  } catch (error) {
    console.error('Error:', error);
    if (error.stack) console.error(error.stack);
    await prisma.$disconnect();
    process.exit(1);
  }
}

recalculate();
