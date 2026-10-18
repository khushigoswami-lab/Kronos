import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { flattenIntoSectionBlocks } from "@/lib/slide-manager/section-flatten";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";
import { z } from "zod";
import { Prisma } from "@prisma/client";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

type AuthorizedSectionsChapter = {
  id: string;
  settings: unknown;
};

type SectionsAccess =
  | { chapter: AuthorizedSectionsChapter }
  | { response: NextResponse };

async function getChapterAndCheckAccess(
  chapterId: string,
  capability: "ppt.read" | "ppt.edit",
): Promise<SectionsAccess> {
  const session = await auth();
  const authorization = await authorizePptChapterAction(session, chapterId, capability);
  if (!authorization.ok) return { response: pptAuthErrorResponse(authorization) };

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, settings: true },
  });

  if (!chapter) {
    return { response: NextResponse.json({ error: "Chapter not found" }, { status: 404 }) };
  }

  return { chapter };
}

function resolveConfiguredSections(settings: unknown): string[] {
  const configured = settings && typeof settings === "object" && !Array.isArray(settings)
    ? (settings as Record<string, unknown>).slideSections
    : null;
  if (Array.isArray(configured) && configured.length > 0 && configured.every((section) => typeof section === "string")) {
    return configured;
  }
  return [...SLIDE_SECTIONS];
}

async function withLockedChapter(
  chapterId: string,
  write: (tx: Prisma.TransactionClient, chapter: AuthorizedSectionsChapter) => Promise<NextResponse>,
) {
  return prisma.$transaction(async tx => {
    // Use the same namespace lock as layout Save, reorder, archive and restore.
    // Read settings and slides only AFTER the lock; no precomputed positions or
    // old settings may be written over a Save that just committed.
    // Chapter first, then SlideDefinition. Allow history FK KEY SHARE locks.
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
    const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { id: true, settings: true } });
    if (!chapter) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    return write(tx, chapter);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// GET /api/chapters/[chapterId]/slide-sections
export async function GET(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId, "ppt.read");
  if (!("chapter" in authRes)) return authRes.response;

  const sections = resolveConfiguredSections(authRes.chapter.settings);
  return NextResponse.json({ sections });
}

const addSectionSchema = z.object({
  name: z.string().trim().min(1).max(100),
  insertAfter: z.string().optional(),
  insertIndex: z.number().int().optional(),
});

// POST /api/chapters/[chapterId]/slide-sections (Add Section)
export async function POST(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId, "ppt.edit");
  if (!("chapter" in authRes)) return authRes.response;

  const body = await req.json().catch(() => null);
  const parsed = addSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid section data" }, { status: 400 });
  }

  const { name, insertAfter, insertIndex } = parsed.data;
  return withLockedChapter(chapterId, async (tx, chapter) => {
    const currentSections = resolveConfiguredSections(chapter.settings);

    if (currentSections.some((s) => s.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json({ error: "A section with this name already exists" }, { status: 400 });
    }

    const nextSections = [...currentSections];
    if (typeof insertIndex === "number" && insertIndex >= 0 && insertIndex <= nextSections.length) {
      nextSections.splice(insertIndex, 0, name);
    } else if (insertAfter) {
      const idx = nextSections.indexOf(insertAfter);
      if (idx !== -1) {
        nextSections.splice(idx + 1, 0, name);
      } else {
        nextSections.push(name);
      }
    } else {
      nextSections.push(name);
    }

    const currentSettings = (chapter.settings as Record<string, Prisma.JsonValue>) || {};
    await tx.chapter.update({
      where: { id: chapterId },
      data: {
        settings: {
          ...currentSettings,
          slideSections: nextSections,
        },
      },
    });

    return NextResponse.json({ sections: nextSections });
  });
}

const patchSectionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rename"),
    oldName: z.string().trim().min(1),
    newName: z.string().trim().min(1).max(100),
  }),
  z.object({
    action: z.literal("reorder"),
    orderedSections: z.array(z.string().trim().min(1)).min(1),
    expectedRevision: z.string().optional(),
    baseOrder: z.array(z.string().min(1)).optional(),
  }),
]);

// PATCH /api/chapters/[chapterId]/slide-sections (Rename or Reorder Sections)
export async function PATCH(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId, "ppt.edit");
  if (!("chapter" in authRes)) return authRes.response;

  const body = await req.json().catch(() => null);
  const parsed = patchSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  if (parsed.data.action === "reorder") {
    const seen = new Set<string>();
    for (const name of parsed.data.orderedSections) {
      const normalized = name.toLowerCase(); // schema has already trimmed it
      if (seen.has(normalized)) {
        return NextResponse.json({ error: `Duplicate section name: "${name}"` }, { status: 400 });
      }
      seen.add(normalized);
    }
  }

  return withLockedChapter(chapterId, async (tx, chapter) => {
    const currentSections = resolveConfiguredSections(chapter.settings);
    const currentSettings = (chapter.settings as Record<string, Prisma.JsonValue>) || {};

    if (parsed.data.action === "rename") {
      const { oldName, newName } = parsed.data;
      if (oldName === newName) {
        return NextResponse.json({ sections: currentSections });
      }

      if (
        currentSections.some(
          (s) => s.toLowerCase() === newName.toLowerCase() && s.toLowerCase() !== oldName.toLowerCase()
        )
      ) {
        return NextResponse.json({ error: "A section with this new name already exists" }, { status: 400 });
      }

      const nextSections = currentSections.map((s) => (s === oldName ? newName : s));
      if (!nextSections.includes(newName)) {
        nextSections.push(newName);
      }

      // Atomically update chapter settings and all slide definitions in this section
      await tx.chapter.update({
        where: { id: chapterId },
        data: {
          settings: {
            ...currentSettings,
            slideSections: nextSections,
          },
        },
      });
      await tx.slideDefinition.updateMany({
        where: { chapterId, section: oldName },
        data: { section: newName },
      });

      return NextResponse.json({ sections: nextSections });
    }

    if (parsed.data.action === "reorder") {
      const { orderedSections, expectedRevision, baseOrder } = parsed.data;

      // K1.1 SC4: the deck is generated in SlideDefinition.displayOrder, so a
      // section move must renumber the slides too, not only the settings list.
      // Re-emit a contiguous displayOrder with the section blocks in the new
      // order (slides keep their order inside a section) and write only the
      // rows whose position actually changes.
      const slideRows = await tx.slideDefinition.findMany({
        where: { chapterId, isArchived: false },
        orderBy: { displayOrder: "asc" },
        select: { id: true, section: true, displayOrder: true, isEnabled: true },
      });
      // The live section hook sends neither guard today. Keep that compatible,
      // but enforce any supplied snapshot before changing settings or slides.
      // baseOrder is the complete live slide-ID order observed by the caller;
      // expectedRevision additionally covers enabled flags/sections/settings.
      if (expectedRevision !== undefined || baseOrder !== undefined) {
        const currentRevision = computeLayoutRevision(slideRows,
          currentSections.map((name, order) => ({ id: name, name, order })));
        if ((expectedRevision !== undefined && expectedRevision !== currentRevision) ||
            (baseOrder !== undefined && (baseOrder.length !== slideRows.length ||
              slideRows.some((slide, i) => slide.id !== baseOrder[i])))) {
          return NextResponse.json({ code: "STALE_LAYOUT", currentRevision }, { status: 409 });
        }
      }
      const flattened = flattenIntoSectionBlocks(slideRows, orderedSections);
      await tx.chapter.update({
        where: { id: chapterId },
        data: {
          settings: {
            ...currentSettings,
            slideSections: orderedSections,
          },
        },
      });
      for (const [index, slide] of flattened.entries()) {
        if (slide.displayOrder !== index + 1) {
          await tx.slideDefinition.update({ where: { id: slide.id }, data: { displayOrder: index + 1 } });
        }
      }

      return NextResponse.json({ sections: orderedSections });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  });
}

const deleteSectionSchema = z.object({
  name: z.string().trim().min(1),
});

// DELETE /api/chapters/[chapterId]/slide-sections (Delete Section - only if 0 slides)
export async function DELETE(req: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId, "ppt.edit");
  if (!("chapter" in authRes)) return authRes.response;

  const body = await req.json().catch(() => null);
  const parsed = deleteSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid section name" }, { status: 400 });
  }

  const { name } = parsed.data;
  return withLockedChapter(chapterId, async (tx, chapter) => {

    // Archived rows are recoverable history, not members of the visible section.
    const slideCount = await tx.slideDefinition.count({
      where: { chapterId, section: name, isArchived: false },
    });

    if (slideCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete section "${name}" because it contains ${slideCount} slide${
            slideCount === 1 ? "" : "s"
          }. Please move the slides to another section first.`,
        },
        { status: 400 }
      );
    }

    const currentSections = resolveConfiguredSections(chapter.settings);
    const nextSections = currentSections.filter((s) => s !== name);
    const currentSettings = (chapter.settings as Record<string, Prisma.JsonValue>) || {};

    await tx.chapter.update({
      where: { id: chapterId },
      data: {
        settings: {
          ...currentSettings,
          slideSections: nextSections,
        },
      },
    });

    return NextResponse.json({ sections: nextSections });
  });
}
