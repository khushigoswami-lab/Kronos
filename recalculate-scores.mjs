#!/usr/bin/env node
import { PrismaClient } from '@prisma/client';
import { recalculateAllScores } from './.next/standalone/src/lib/scoring/calculator.js';

const prisma = new PrismaClient();

async function recalculate() {
  try {
    // Get Kronos chapter
    const chapter = await prisma.chapter.findFirst({
      where: { name: 'Kronos' }
    });

    if (!chapter) {
      console.error('Kronos chapter not found');
      process.exit(1);
    }

    console.log('Recalculating scores for Kronos chapter...');
    const result = await recalculateAllScores(chapter.id);

    console.log('Score recalculation complete!');
    console.log('Months processed:', result.monthsProcessed);
    console.log('Members processed:', result.membersProcessed);
  } catch (error) {
    console.error('Error recalculating scores:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

recalculate();
