import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import {
  authorizeChapterAction,
  type ChapterAction,
  type ChapterActionActor,
} from "@/lib/authorization/chapter-action";

export type AuthorizedPptChapter =
  | { ok: true; chapterId: string }
  | {
      ok: false;
      status: 400 | 401 | 403;
      error: "No chapter context" | "Unauthorized" | "Forbidden";
    };

export type PptChapterActionAuthorization =
  | { ok: true; chapterId: string; actor: ChapterActionActor }
  | { ok: false; status: number; error: string };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isValidPptJobId(jobId: string): boolean {
  return UUID_RE.test(jobId);
}

/**
 * Authorize a PPT operation using the live chapter-action policy.
 *
 * The request context is intentionally passed through unchanged. In
 * particular, this never falls back to the session's chapter or role: the
 * central policy re-reads the current user, chapter, grants and designations.
 */
export async function authorizePptChapterAction(
  session: Session | null,
  requestedChapterId: string | null,
  capability: ChapterAction,
): Promise<PptChapterActionAuthorization> {
  const authorization = await authorizeChapterAction(
    session,
    requestedChapterId?.trim() || null,
    capability,
  );
  if (authorization.ok) {
    if (!authorization.actor.chapterId) {
      return {
        ok: false,
        status: 400,
        error: "An explicit chapter context is required",
      };
    }
    return {
      ok: true,
      chapterId: authorization.actor.chapterId,
      actor: authorization.actor,
    };
  }

  let error = authorization.response.status === 401 ? "Unauthorized" : "Forbidden";
  try {
    const body = await authorization.response.clone().json();
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      error = body.error;
    }
  } catch {
    // The central response is JSON today, but retain a safe response if that
    // implementation changes rather than surfacing its body to a caller.
  }
  return { ok: false, status: authorization.response.status, error };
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
  authorization:
    | Extract<AuthorizedPptChapter, { ok: false }>
    | Extract<PptChapterActionAuthorization, { ok: false }>,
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
  const segments = src.replace(/\\/g, "/").split("/");
  if (
    segments.length < 5 ||
    segments[0] !== "" ||
    segments[1] !== "uploads" ||
    segments[2] !== "layouts"
  ) {
    return null;
  }

  const chapterId = segments[3];
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(chapterId)) return null;
  if (segments.slice(4).some((segment) => !segment || segment === "." || segment === "..")) {
    return null;
  }
  return chapterId;
}
