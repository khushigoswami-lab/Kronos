#!/usr/bin/env node
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function triggerFetch() {
  try {
    // Get Kronos chapter
    const chapter = await prisma.chapter.findFirst({
      where: { name: 'Kronos' }
    });

    if (!chapter) {
      console.error('Kronos chapter not found');
      process.exit(1);
    }

    // Create full fetch job (PALMS, SPONSOR, SLIPS_AUDIT)
    const job = await prisma.bniFetchJob.create({
      data: {
        chapterId: chapter.id,
        reportTypes: ['PALMS', 'SPONSOR', 'SLIPS_AUDIT'],
        priority: 10,
        status: 'PENDING',
        triggeredBy: 'BNI_WORKER',
        triggerType: 'MANUAL',
      },
    });

    console.log('Full fetch job created successfully');
    console.log('Job ID:', job.id);
    console.log('Report types:', job.reportTypes);
    console.log('Status:', job.status);
  } catch (error) {
    console.error('Error creating fetch job:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

triggerFetch();
