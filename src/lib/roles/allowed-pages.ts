import { AVAILABLE_PAGES } from "@/components/roles/role-page-options";
import { CORE_PAGES, PLAN_PAGES } from "@/lib/plans";

const PAGE_PATH_BY_ID = new Map(AVAILABLE_PAGES.map((page) => [page.id, page.path]));
const REGISTERED_ROOTS = new Set([
  ...PAGE_PATH_BY_ID.values(),
  ...Object.values(PLAN_PAGES).flat(),
  ...CORE_PAGES,
  "/ppt-builder",
]);

/** Resolve a grant without URL decoding or broadening a descendant to its root. */
export function normalizeAllowedPage(raw: string): string | null {
  const value = raw.trim().replace(/\/+$/, "");
  // Only plain path segments are valid: no URL, query, fragment, traversal,
  // encoded separator, backslash or interior empty segment can become a grant.
  if (!/^\/?[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(value)) return null;
  const path = PAGE_PATH_BY_ID.get(value) ?? (value.startsWith("/") ? value : `/${value}`);
  const root = `/${path.split("/")[1]}`;
  // The historical global dashboard value can be retained by an ordinary
  // account save, but it has no chapter descendants or chapter page grant.
  if (root === "/dashboard" && path !== root) return null;
  return REGISTERED_ROOTS.has(root) ? path : null;
}

/** Normalize legacy grants; callers must fail closed if a nonempty list becomes empty. */
export function normalizeAllowedPages(pages: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const raw of pages) {
    const path = normalizeAllowedPage(raw);
    if (path) seen.add(path);
  }
  return [...seen];
}

/** Preserve denied legacy accounts when a save removes every obsolete grant. */
export function normalizeAllowedPagesForSave(pages: readonly string[]): string[] {
  const normalized = normalizeAllowedPages(pages);
  // [] historically means unrestricted. The existing global-only marker is
  // retained in storage but rejected by login and every live LT refresh.
  return pages.length > 0 && normalized.length === 0 ? ["/dashboard"] : normalized;
}

/** Global redirect-only values are metadata, never a usable chapter grant. */
export function normalizeChapterAllowedPages(pages: readonly string[]): string[] {
  return normalizeAllowedPages(pages).filter((page) => page !== "/dashboard");
}
