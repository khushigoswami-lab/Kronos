import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { userCanAccessChapter } from "@/lib/chapter-access";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ChapterRouteRecord = {
  id: string;
  slug: string;
  name: string;
  status: string;
};

export async function resolveChapterFromRouteParam(
  chapterIdOrSlug: string,
): Promise<ChapterRouteRecord | null> {
  const isUuid = UUID_RE.test(chapterIdOrSlug);
  if (isUuid) {
    return prisma.chapter.findFirst({
      where: { id: chapterIdOrSlug },
      select: { id: true, slug: true, name: true, status: true },
    });
  }

  const normalized = chapterIdOrSlug.toLowerCase();
  return prisma.chapter.findFirst({
    where: {
      OR: [
        { slug: chapterIdOrSlug },
        { slug: normalized },
        ...(normalized === "kronos" || normalized === "kronos1" ? [{ slug: "test-kronos" }] : []),
        ...(normalized === "test-kronos" ? [{ slug: "kronos" }, { slug: "kronos1" }] : []),
        { name: { equals: chapterIdOrSlug, mode: "insensitive" } },
      ],
    },
    select: { id: true, slug: true, name: true, status: true },
  });
}

/** True when the user may read/write this chapter (primary or supporting). */
export async function userMayAccessChapterRoute(
  user: { id: string; role: string } | null | undefined,
  chapterId: string,
): Promise<boolean> {
  if (!user?.id) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return userCanAccessChapter(user.id, user.role, chapterId);
}

/**
 * Resolve :chapterId (uuid or slug) and enforce access.
 * Returns the chapter row or a ready-to-return NextResponse.
 */
export async function assertChapterRouteAccess(
  user: { id: string; role: string } | null | undefined,
  chapterIdOrSlug: string,
  options?: { requireActive?: boolean },
): Promise<{ chapter: ChapterRouteRecord } | NextResponse> {
  if (!user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const chapter = await resolveChapterFromRouteParam(chapterIdOrSlug);
  if (!chapter || (options?.requireActive !== false && chapter.status !== "ACTIVE")) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }

  const allowed = await userMayAccessChapterRoute(user, chapter.id);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return { chapter };
}
