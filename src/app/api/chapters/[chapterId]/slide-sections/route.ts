import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { flattenIntoSectionBlocks } from "@/lib/slide-manager/section-flatten";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";
import { z } from "zod";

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
  const currentSections = resolveConfiguredSections(authRes.chapter.settings);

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

  const currentSettings = (authRes.chapter.settings as Record<string, unknown>) || {};
  await prisma.chapter.update({
    where: { id: chapterId },
    data: {
      settings: {
        ...currentSettings,
        slideSections: nextSections,
      },
    },
  });

  return NextResponse.json({ sections: nextSections });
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

  const currentSections = resolveConfiguredSections(authRes.chapter.settings);
  const currentSettings = (authRes.chapter.settings as Record<string, unknown>) || {};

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
    await prisma.$transaction([
      prisma.chapter.update({
        where: { id: chapterId },
        data: {
          settings: {
            ...currentSettings,
            slideSections: nextSections,
          },
        },
      }),
      prisma.slideDefinition.updateMany({
        where: { chapterId, section: oldName },
        data: { section: newName },
      }),
    ]);

    return NextResponse.json({ sections: nextSections });
  }

  if (parsed.data.action === "reorder") {
    const { orderedSections } = parsed.data;

    // K1.1 SC4: the deck is generated in SlideDefinition.displayOrder, so a
    // section move must renumber the slides too, not only the settings list.
    // Re-emit a contiguous displayOrder with the section blocks in the new
    // order (slides keep their order inside a section) and write only the
    // rows whose position actually changes.
    const slideRows = await prisma.slideDefinition.findMany({
      where: { chapterId },
      orderBy: { displayOrder: "asc" },
      select: { id: true, section: true, displayOrder: true },
    });
    const flattened = flattenIntoSectionBlocks(slideRows, orderedSections);
    const displayOrderUpdates = flattened.flatMap((slide, index) =>
      slide.displayOrder === index + 1
        ? []
        : [
            prisma.slideDefinition.update({
              where: { id: slide.id },
              data: { displayOrder: index + 1 },
            }),
          ],
    );

    await prisma.$transaction([
      prisma.chapter.update({
        where: { id: chapterId },
        data: {
          settings: {
            ...currentSettings,
            slideSections: orderedSections,
          },
        },
      }),
      ...displayOrderUpdates,
    ]);

    return NextResponse.json({ sections: orderedSections });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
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

  // Archived rows are recoverable history, not members of the visible section.
  const slideCount = await prisma.slideDefinition.count({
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

  const currentSections = resolveConfiguredSections(authRes.chapter.settings);
  const nextSections = currentSections.filter((s) => s !== name);
  const currentSettings = (authRes.chapter.settings as Record<string, unknown>) || {};

  await prisma.chapter.update({
    where: { id: chapterId },
    data: {
      settings: {
        ...currentSettings,
        slideSections: nextSections,
      },
    },
  });

  return NextResponse.json({ sections: nextSections });
}
