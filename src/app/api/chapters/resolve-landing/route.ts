import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { chooseChapterLanding } from "@/lib/chapter-landing";
import { resolvePublicProfileChapterAlias } from "@/lib/profile-chapter-alias";
import { assertChapterRouteAccess } from "@/lib/chapter-api-access";

// Landing resolution supplies identity only; chapter pages fetch their own data.
const select = { id: true, name: true, slug: true, status: true } as const;
const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return json({ error: "Unauthorized" }, 401);
    const actor = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true, chapterId: true, status: true, activationPending: true },
    });
    if (!actor || actor.status !== "ACTIVE" || actor.activationPending ||
      !["SUPER_ADMIN", "CHAPTER_ADMIN", "LT_MEMBER"].includes(actor.role))
      return json({ error: "Forbidden" }, 403);

    const slug = request.nextUrl.searchParams.get("slug");
    let chapter;
    if (slug !== null) {
      const requestedSlug = slug.trim().toLowerCase();
      // Exact slug ownership always wins, including an inactive source's own link.
      chapter = await prisma.chapter.findUnique({ where: { slug: requestedSlug }, select });
      const useLegacySource = !chapter && requestedSlug === "kronos1";
      if (useLegacySource) {
        // S5.5 SC3's known historical URL names the retained source, not a target.
        // Its existing immutable consolidation link must still validate below.
        chapter = await prisma.chapter.findUnique({ where: { slug: "test-kronos" }, select });
      }
      if (chapter && (useLegacySource || chapter.status !== "ACTIVE")) {
        const alias = await resolvePublicProfileChapterAlias(chapter.id, prisma);
        if (alias.kind === "CANONICAL_REDIRECT") {
          const canonicalSlug = decodeURIComponent(alias.canonicalUrl.slice("/profile/".length));
          chapter = await prisma.chapter.findUnique({ where: { slug: canonicalSlug }, select });
        } else {
          return json({ error: "Chapter not found" }, 404);
        }
      }
      if (!chapter || chapter.status !== "ACTIVE") return json({ error: "Chapter not found" }, 404);
    } else {
      const lastId = actor.role === "SUPER_ADMIN"
        ? request.nextUrl.searchParams.get("chapterId")
        : actor.chapterId;
      const last = lastId
        ? await prisma.chapter.findUnique({ where: { id: lastId }, select })
        : null;
      const first = actor.role === "SUPER_ADMIN" && last?.status !== "ACTIVE"
        ? await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, orderBy: [{ name: "asc" }, { id: "asc" }], select })
        : null;
      chapter = chooseChapterLanding(last, first);
      if (!chapter) return json({ data: null });
    }

    // Merge provenance redirects identity only; it never grants chapter access.
    const access = await assertChapterRouteAccess(actor, chapter.id);
    if (access instanceof NextResponse) return access;
    return json({ data: chapter });
  } catch (error) {
    console.error("Error resolving chapter landing:", error);
    return json({ error: "Unable to resolve an active chapter." }, 500);
  }
}
