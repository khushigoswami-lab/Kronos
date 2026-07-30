import { prisma } from "@/lib/prisma";
import type { Session } from "next-auth";

// Resolve which chapter the request operates on. Used by the master-layout
// endpoints (list, get, create, patch, delete, bootstrap) to enforce
// chapter scoping while accommodating SUPER_ADMINs who may not have a
// session-bound chapterId.
//
// Rules:
//   - Non-admin / CHAPTER_ADMIN  → must use their own session.chapterId.
//     ?chapterId=<other> → 403 forbidden.
//   - SUPER_ADMIN               → ?chapterId wins, then session.chapterId,
//     then "first chapter in DB" as a final fallback (single-tenant
//     installs like Kronos start with one chapter and want zero
//     ceremony).
//
// Returns either { chapterId } when resolution succeeds, or { error }
// with a status code the caller passes straight through to NextResponse.
export type ChapterResolution =
  | { ok: true; chapterId: string }
  | { ok: false; status: number; error: string };

export async function resolveChapterContext(
  session: Session,
  requestedChapterId: string | null,
): Promise<ChapterResolution> {
  const role = session.user.role;
  const sessionChapterId = session.user.chapterId ?? null;

  if (role !== "SUPER_ADMIN") {
    if (requestedChapterId && requestedChapterId.trim() !== "" && requestedChapterId !== sessionChapterId) {
      return { ok: false, status: 403, error: "Forbidden" };
    }
    if (!sessionChapterId) {
      return {
        ok: false,
        status: 400,
        error: "No chapter context — assign user to a chapter",
      };
    }
    return { ok: true, chapterId: sessionChapterId };
  }

  // SUPER_ADMIN path — accept explicit override, then session, then any
  // chapter that exists. The last fallback unblocks single-tenant installs
  // where Sasha has SUPER_ADMIN but no session-scoped chapter.
  if (requestedChapterId && requestedChapterId.trim() !== "") return { ok: true, chapterId: requestedChapterId };
  if (sessionChapterId) return { ok: true, chapterId: sessionChapterId };
  const fallback = await prisma.chapter.findFirst({
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (!fallback) {
    return {
      ok: false,
      status: 400,
      error: "No chapter context — no chapters exist",
    };
  }
  return { ok: true, chapterId: fallback.id };
}
