/**
 * R11 / M34 — server-side helper for "who is the current admin" used by
 * mutation handlers to populate the new `updatedBy` columns on
 * SlideDefinition / RoleDefinition / RoleSlideMapping / ChapterDesignation.
 *
 * Returns `{ id, name }` when a NextAuth session exists, or `null` when:
 *   - Called from a request with no session cookie (e.g. cron, webhook,
 *     internal trigger).
 *   - The session payload is missing an `id`.
 *
 * Mutation handlers should write `updatedBy: (await getSessionUser())?.id ?? null`
 * — never throw on absence. Unauthenticated paths must continue to work for
 * the same reason the columns are nullable in Prisma.
 *
 * `name` is "First Last" trimmed, falling back to the email prefix if no
 * name is present. The badge UI uses this for the "by Sasha" rendering and
 * never assumes it's non-null in case the underlying user shape ever
 * changes.
 */
import { auth } from "@/lib/auth";

export interface SessionUserSummary {
  id: string;
  name: string;
}

export async function getSessionUser(): Promise<SessionUserSummary | null> {
  try {
    const session = await auth();
    const user = session?.user;
    if (!user || !user.id) return null;

    const first = (user.firstName ?? "").trim();
    const last = (user.lastName ?? "").trim();
    const composed = `${first} ${last}`.trim();
    if (composed) {
      return { id: user.id, name: composed };
    }

    // Fall back to email local-part if the user record carries no name.
    const email = (user.email ?? "").trim();
    if (email) {
      const local = email.split("@")[0];
      return { id: user.id, name: local || email };
    }

    return { id: user.id, name: user.id };
  } catch {
    // Defensive: middleware or upstream auth issues must not break mutation
    // routes. Treat any error as "no session" and let the route write null.
    return null;
  }
}
