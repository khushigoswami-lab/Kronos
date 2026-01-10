import { PrismaClient } from '@prisma/client';
import { recalculateAllScores } from '../src/lib/scoring/calculator.js';

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Finding Kronos chapter...');
    const chapter = await prisma.chapter.findFirst({
      where: { name: 'Kronos' }
    });

    if (!chapter) {
      console.error('Kronos chapter not found');
      process.exit(1);
    }

    console.log(`Found chapter: ${chapter.name} (ID: ${chapter.id})`);
    console.log('\nStarting score recalculation...');

    const result = await recalculateAllScores(chapter.id);

    console.log('\n=== Recalculation Complete ===');
    console.log(`Months processed: ${result.monthsProcessed}`);
    console.log(`Members processed: ${result.membersProcessed}`);

    // Verify sponsor scores were calculated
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
      ]
    });

    console.log(`\nFound ${sponsorScores.length} member-months with sponsor scores:`);

    const byMonth = new Map<string, Array<{name: string, count: number, score: number}>>();
    sponsorScores.forEach(s => {
      if (!byMonth.has(s.month)) {
        byMonth.set(s.month, []);
      }
      byMonth.get(s.month)!.push({
        name: `${s.member.firstName} ${s.member.lastName}`,
        count: s.sponsorCount,
        score: s.sponsorScore
      });
    });

    Array.from(byMonth.entries()).sort().forEach(([month, members]) => {
      console.log(`\n${month}:`);
      members.forEach(m => {
        console.log(`  ${m.name}: ${m.count} sponsors → ${m.score} points`);
      });
    });

    console.log('\n✓ Recalculation successful!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
