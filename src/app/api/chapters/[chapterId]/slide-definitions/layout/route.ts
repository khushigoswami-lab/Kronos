import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";

interface RouteParams { params: Promise<{ chapterId: string }> }
const layoutSchema = z.object({
  expectedRevision: z.string().optional(),
  changes: z.union([z.array(z.object({
    id: z.string().min(1),
    displayOrder: z.number().int().positive(),
    isEnabled: z.boolean().optional(),
    section: z.string().min(1).max(100).optional(),
  }).strict()), z.array(z.object({ id: z.string().min(1), isEnabled: z.boolean() }).strict()).min(1)]),
  sections: z.array(z.string().trim().min(1).max(100)).min(1).optional(),
}).strict();

async function readLayout(tx: Prisma.TransactionClient, chapterId: string) {
  const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { settings: true } });
  if (!chapter) return null;
  const definitions = await tx.slideDefinition.findMany({
    where: { chapterId, isArchived: false },
    select: { id: true, displayOrder: true, isEnabled: true, section: true },
    orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
  });
  const settings = chapter.settings && typeof chapter.settings === "object" && !Array.isArray(chapter.settings)
    ? chapter.settings : {};
  const configured = settings.slideSections;
  const sections = Array.isArray(configured) && configured.length > 0 && configured.every(s => typeof s === "string")
    ? configured as string[] : [...SLIDE_SECTIONS];
  const sectionRows = sections.map((name, order) => ({ id: name, order, name }));
  const revision = computeLayoutRevision(definitions, sectionRows);
  return { definitions, sections: sectionRows, settings, revision };
}

function stale(currentRevision: string) {
  return NextResponse.json({ code: "STALE_LAYOUT", currentRevision }, { status: 409 });
}
const missingChapter = () => NextResponse.json({ error: "Chapter not found" }, { status: 404 });

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    // A single snapshot includes both settings and definitions.
    return await prisma.$transaction(async tx => {
      const layout = await readLayout(tx, chapterId);
      return layout ? NextResponse.json({ definitions: layout.definitions, sections: layout.sections, revision: layout.revision }, { headers: { "Cache-Control": "no-store" } }) : missingChapter();
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch {
    return NextResponse.json({ error: "Failed to read slide layout" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  try {
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const parsed = layoutSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid layout payload" }, { status: 400 });
    const { expectedRevision, changes, sections } = parsed.data;
    const fullLayout = changes.every(s => "displayOrder" in s);
    const positions = changes.flatMap(s => "displayOrder" in s ? [s.displayOrder] : []);
    if (new Set(changes.map(s => s.id)).size !== changes.length ||
        (fullLayout && (new Set(positions).size !== changes.length || positions.some(p => p > changes.length))) ||
        (!fullLayout && sections !== undefined) ||
        (sections && new Set(sections.map(s => s.toLowerCase())).size !== sections.length)) {
      return NextResponse.json({ error: "Layout IDs, positions and section names must be unique" }, { status: 400 });
    }

    // A stats-only commit can invalidate the Serializable snapshot without
    // changing the layout. Retry only serialization failures, at most 3 attempts.
    // Each attempt starts at the Chapter lock and re-checks expectedRevision,
    // so a genuinely stale save still returns 409 with zero writes.
    for (let attempt = 1; ; attempt++) {
      try {
        return await prisma.$transaction(async tx => {
          // Chapter first, then SlideDefinition writes. Previously FOR UPDATE;
          // FOR NO KEY UPDATE still serializes layout writers but allows KEY SHARE
          // from K6.1 history-row foreign keys, avoiding a Chapter/slide deadlock.
          // Serializable also detects uncooperating writers.
          await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
          const layout = await readLayout(tx, chapterId);
          if (!layout) return missingChapter();
          const byId = new Map(layout.definitions.map(s => [s.id, s]));
          if (changes.some(s => !byId.has(s.id))) {
            return NextResponse.json({ error: "Slide IDs must be live definitions of this chapter" }, { status: 400 });
          }
          if (!expectedRevision || expectedRevision !== layout.revision) return stale(layout.revision);
          if (fullLayout && changes.length !== layout.definitions.length) {
            return NextResponse.json({ error: "Every live slide must be included" }, { status: 400 });
          }
          if (sections) {
            await tx.chapter.update({ where: { id: chapterId }, data: {
              settings: { ...layout.settings, slideSections: sections } as Prisma.InputJsonValue,
            } });
          }
          for (const { id, ...change } of changes) {
            const updated = await tx.slideDefinition.updateMany({
              where: { id, chapterId, isArchived: false },
              data: { ...change, updatedBy: authorization.actor.userId },
            });
            if (updated.count !== 1) throw new Error("Slide changed during layout save");
          }
          const saved = await readLayout(tx, chapterId);
          return NextResponse.json({ success: true, revision: saved!.revision });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        const serializationFailure = error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40001"));
        if (!serializationFailure || attempt >= 3) throw error;
        await new Promise(resolve => setTimeout(resolve, 25 * attempt));
      }
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))))) {
      // The failed transaction has rolled back. Obtain the winner's revision
      // from a fresh snapshot after retries are exhausted (deadlocks are not retried).
      const current = await prisma.$transaction(tx => readLayout(tx, chapterId), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
      return current ? stale(current.revision) : missingChapter();
    }
    return NextResponse.json({ error: "Failed to save slide layout" }, { status: 500 });
  }
}
