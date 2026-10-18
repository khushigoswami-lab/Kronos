import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { auth } from '@/lib/auth';
import { authorizeChapterAction } from '@/lib/authorization/chapter-action';
import { prisma } from '@/lib/prisma';
import { buildCopyIndex, NON_COPYABLE_SLIDE_KEYS } from '@/lib/ppt/copy-follows-original.mjs';

interface RouteParams { params: Promise<{ chapterId: string; slideId: string }> }

// Compatibility URL: Use This Slide Again. Resolve content on render, never copy it here.
export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, slideId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, 'ppt.edit');
    if (!authorization.ok) return authorization.response;

    return await prisma.$transaction(async tx => {
      // Serialize the shared order namespace and coordinate with original deletion.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
      const definitions = await tx.slideDefinition.findMany({ where: { chapterId } });
      const source = definitions.find(def => def.id === slideId);
      if (!source) return NextResponse.json({ error: 'Slide definition not found' }, { status: 404 });
      const root = buildCopyIndex(definitions).rootFor(source);
      if (!root || source.isArchived || NON_COPYABLE_SLIDE_KEYS.has(root.slideKey)) {
        return NextResponse.json({ code: 'SLIDE_CANNOT_BE_COPIED', error: 'This slide cannot be used again. Its original must be an available, copyable slide in this chapter.' }, { status: 409 });
      }
      // Archived rows retain their exact saved order throughout recovery.
      await tx.slideDefinition.updateMany({ where: { chapterId, isArchived: false, displayOrder: { gt: source.displayOrder } }, data: { displayOrder: { increment: 1 } } });
      const copy = await tx.slideDefinition.create({ data: {
        chapterId, slideKey: `slide_copy_${randomBytes(6).toString('hex')}`,
        copyOfSlideId: root.id, label: `${root.label} (Copy)`, section: source.section,
        slideType: root.slideType, templateKey: root.templateKey, isCustom: true,
        isEnabled: source.isEnabled, displayOrder: source.displayOrder + 1,
        config: {}, masterLayoutId: null, appliedLayoutSnapshot: Prisma.DbNull,
        updatedBy: authorization.actor.userId,
      } });
      return NextResponse.json({ data: copy }, { status: 201 });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ code: 'SLIDE_CHANGED', error: 'Slides changed while copying. Refresh and retry.' }, { status: 409 });
    }
    console.error('Error using slide again:', error);
    return NextResponse.json({ error: 'This slide could not be used again. Refresh and retry.' }, { status: 500 });
  }
}
