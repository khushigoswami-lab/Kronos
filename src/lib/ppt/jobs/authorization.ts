import type { Session } from "next-auth";
import { NextResponse } from "next/server";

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

/**
 * Resolve the chapter a PPT caller may access.
 *
 * Fail closed: never invent a chapter (no first-ACTIVE / oldest-chapter /
 * "default" / kronos slug fallback). SUPER_ADMIN must supply an explicit
 * chapterId (query/body) or already have one on the session.
 */
export async function resolveAuthorizedPptChapter(
  session: Session | null,
  requestedChapterId: string | null,
): Promise<AuthorizedPptChapter> {
  if (!session?.user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const requested =
    typeof requestedChapterId === "string" && requestedChapterId.trim()
      ? requestedChapterId.trim()
      : null;

  if (session.user.role === "SUPER_ADMIN") {
    if (requested) {
      return { ok: true, chapterId: requested };
    }
    if (session.user.chapterId) {
      return { ok: true, chapterId: session.user.chapterId };
    }
    return { ok: false, status: 400, error: "No chapter context" };
  }

  if (!session.user.chapterId) {
    return { ok: false, status: 400, error: "No chapter context" };
  }
  if (requested && requested !== session.user.chapterId) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true, chapterId: session.user.chapterId };
}

export function pptAuthErrorResponse(
  authorization: Extract<AuthorizedPptChapter, { ok: false }> | Extract<PptJobAuthorization, { ok: false }>,
): NextResponse {
  return NextResponse.json(
    { error: authorization.error },
    { status: authorization.status },
  );
}

/** Parse chapterId from query string (?chapterId=) or JSON body field. */
export function readRequestedChapterId(
  searchParams: URLSearchParams,
  body?: unknown,
): string | null {
  const fromQuery = searchParams.get("chapterId")?.trim();
  if (fromQuery) return fromQuery;
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const value = (body as Record<string, unknown>).chapterId;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Layout assets live at `/uploads/layouts/<chapterId>/<filename>`.
 * Returns null when the path is not a chapter-scoped layouts URL.
 */
export function chapterIdFromLayoutsSrc(src: string): string | null {
  const match = /^\/uploads\/layouts\/([^/]+)\//.exec(src.replace(/\\/g, "/"));
  return match?.[1] ?? null;
}
