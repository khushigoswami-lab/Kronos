import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

async function getChapterAndCheckAccess(chapterId: string) {
  const session = await auth();
  if (!session?.user) {
    return { error: "Unauthorized", status: 401 };
  }

  if (session.user.role === "CHAPTER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return { error: "Forbidden", status: 403 };
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, settings: true },
  });

  if (!chapter) {
    return { error: "Chapter not found", status: 404 };
  }

  return { chapter, session };
}

function resolveConfiguredSections(settings: any): string[] {
  if (Array.isArray(settings?.slideSections) && settings.slideSections.length > 0) {
    return settings.slideSections;
  }
  return [...SLIDE_SECTIONS];
}

// GET /api/chapters/[chapterId]/slide-sections
export async function GET(req: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId);
  if ("error" in authRes) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }

  const sections = resolveConfiguredSections(authRes.chapter.settings);
  return NextResponse.json({ sections });
}

const addSectionSchema = z.object({
  name: z.string().trim().min(1).max(100),
  insertAfter: z.string().optional(),
  insertIndex: z.number().int().optional(),
});

// POST /api/chapters/[chapterId]/slide-sections (Add Section)
export async function POST(req: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId);
  if ("error" in authRes) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }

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
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId);
  if ("error" in authRes) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }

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
    await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        settings: {
          ...currentSettings,
          slideSections: orderedSections,
        },
      },
    });

    return NextResponse.json({ sections: orderedSections });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

const deleteSectionSchema = z.object({
  name: z.string().trim().min(1),
});

// DELETE /api/chapters/[chapterId]/slide-sections (Delete Section - only if 0 slides)
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authRes = await getChapterAndCheckAccess(chapterId);
  if ("error" in authRes) {
    return NextResponse.json({ error: authRes.error }, { status: authRes.status });
  }

  const body = await req.json().catch(() => null);
  const parsed = deleteSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid section name" }, { status: 400 });
  }

  const { name } = parsed.data;

  // Strict check: count how many slides are in this section
  const slideCount = await prisma.slideDefinition.count({
    where: { chapterId, section: name },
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
