#!/usr/bin/env node
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function triggerHistoricalFetches() {
  try {
    // Get Kronos chapter
    const chapter = await prisma.chapter.findFirst({
      where: { name: 'Kronos' }
    });

    if (!chapter) {
      console.error('Kronos chapter not found');
      process.exit(1);
    }

    // Create fetch jobs for Aug-25 to Jan-26
    const months = ['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01'];
    const jobs = [];

    for (const month of months) {
      const job = await prisma.bniFetchJob.create({
        data: {
          chapterId: chapter.id,
          reportTypes: ['SPONSOR'],
          reportMonth: month,
          priority: 10,
          status: 'PENDING',
          triggeredBy: 'BNI_WORKER',
          triggerType: 'MANUAL',
        },
      });
      jobs.push(job);
      console.log(`Created SPONSOR fetch job for ${month}: ${job.id}`);
    }

    console.log(`\nTotal jobs created: ${jobs.length}`);
  } catch (error) {
    console.error('Error creating fetch jobs:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

triggerHistoricalFetches();
