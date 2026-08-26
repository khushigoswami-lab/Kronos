import type { Session } from "next-auth";

import { prisma } from "@/lib/prisma";

export type PptJobAuthorization =
  | { ok: true }
  | { ok: false; status: 401 | 403; error: "Unauthorized" | "Forbidden" };

export type AuthorizedPptChapter =
  | { ok: true; chapterId: string }
  | {
      ok: false;
      status: 400 | 401 | 403;
      error: "No chapter context" | "Unauthorized" | "Forbidden";
    };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isValidPptJobId(jobId: string): boolean {
  return UUID_RE.test(jobId);
}

export function authorizePptJob(
  session: Session | null,
  chapterId: string,
): PptJobAuthorization {
  if (!session?.user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  if (session.user.role === "SUPER_ADMIN") return { ok: true };
  if (session.user.chapterId !== chapterId) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true };
}

export async function resolveAuthorizedPptChapter(
  session: Session | null,
  requestedChapterId: string | null,
): Promise<AuthorizedPptChapter> {
  if (!session?.user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  if (session.user.role !== "SUPER_ADMIN") {
    if (!session.user.chapterId) {
      return { ok: false, status: 400, error: "No chapter context" };
    }
    if (
      requestedChapterId &&
      requestedChapterId !== session.user.chapterId
    ) {
      return { ok: false, status: 403, error: "Forbidden" };
    }
    return { ok: true, chapterId: session.user.chapterId };
  }

  if (requestedChapterId) {
    return { ok: true, chapterId: requestedChapterId };
  }
  if (session.user.chapterId) {
    return { ok: true, chapterId: session.user.chapterId };
  }

  const chapter = await prisma.chapter.findFirst({
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  return chapter
    ? { ok: true, chapterId: chapter.id }
    : { ok: false, status: 400, error: "No chapter context" };
}
