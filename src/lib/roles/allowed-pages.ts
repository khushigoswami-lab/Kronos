import { AVAILABLE_PAGES } from "@/components/roles/role-page-options";

const PAGE_PATH_BY_ID = new Map(AVAILABLE_PAGES.map((page) => [page.id, page.path]));

/**
 * Canonicalise `User.allowedPages` values.
 *
 * Every reader (auth.config gate, Sidebar, authorization, chapter-action) compares
 * against leading-slash paths such as "/showrunner", and builds redirects as
 * `/${chapterSlug}${page}`. A slashless value ("showrunner") therefore silently
 * denies access and redirects to a malformed path.
 *
 * Steps: trim; map an AVAILABLE_PAGES id to its path; add a leading "/";
 * drop trailing "/" (root stays "/"); drop empties; dedupe preserving order.
 *
 * Unknown values are normalized but NOT rejected: legitimate grants exist outside
 * AVAILABLE_PAGES (e.g. "/post-meeting", "/ppt-builder") and the gate also accepts
 * sub-paths, so an allow-list here would reject valid data or lag behind new pages.
 */
export function normalizeAllowedPages(pages: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const raw of pages) {
    let value = raw.trim();
    if (!value) continue;
    value = PAGE_PATH_BY_ID.get(value) ?? value;
    if (!value.startsWith("/")) value = `/${value}`;
    value = value.replace(/\/+$/, "") || "/";
    seen.add(value);
  }
  return [...seen];
}
