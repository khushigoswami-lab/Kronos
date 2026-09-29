// Chapter slugs that are publicly served at the URL root (e.g. /kronos and
// /kronos/<memberId>) via next.config.ts's afterFiles rewrites. Middleware
// must let these pass through unauthenticated; otherwise the auth gate
// redirects /kronos to /login before the rewrite to /public/kronos can fire.
// Edge Runtime can't run Prisma, so the list is maintained here. Adding a
// new chapter? Append its slug. Slugs are lowercase, dashes only.
//
// Kept in its own file (no next/server or next-auth imports) so vitest can
// unit-test the helper without dragging the full middleware module graph.

export const PUBLIC_CHAPTER_SLUGS: ReadonlySet<string> = new Set(["kronos"]);

export const CHAPTER_DASHBOARD_ROUTES: ReadonlySet<string> = new Set([
  "traffic-lights",
  "evolution",
  "scoring-system",
  "members",
  "attendance",
  "profile-reviews",
  "post-meeting",
  "assignments",
  "roles",
  "seating",
  "slide-manager",
  "slide-rules",
  "president-dashboard",
  "showrunner",
  "ppt-builder",
  "settings",
  "upload",
  "summary",
  "layouts",
  "billing",
]);

export function isPublicChapterSlugPath(pathname: string): boolean {
  // Match exactly /<slug> or /<slug>/<segment>. Anything deeper is treated
  // as an auth-protected route to keep the surface area tight.
  const m = /^\/([a-z][a-z0-9-]*)(?:\/([^/]+))?\/?$/.exec(pathname);
  if (!m) return false;
  const slug = m[1];
  const secondSegment = m[2];

  if (!PUBLIC_CHAPTER_SLUGS.has(slug)) return false;
  if (!secondSegment) return true;

  // Reject known protected chapter dashboard routes
  if (CHAPTER_DASHBOARD_ROUTES.has(secondSegment)) return false;

  return true;
}
