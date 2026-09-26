import { DASHBOARD_NAV, ADMIN_NAV } from "@/constants/routes";

/** Path segment → header title overrides (full page name when nav label is short). */
const TITLE_OVERRIDES: Record<string, string> = {
  "traffic-lights": "Traffic Lights Report",
};

/**
 * Resolve the dashboard chrome header title from the current pathname.
 * Uses nav labels by default; overrides for pages that need a fuller name.
 */
export function resolveDashboardPageTitle(pathname: string | null | undefined): string | undefined {
  if (!pathname) return undefined;

  const segments = pathname.split("/").filter(Boolean);
  // /{chapterSlug}/traffic-lights → traffic-lights; /admin/users → users
  const leaf = segments[segments.length - 1];
  if (!leaf) return undefined;

  if (TITLE_OVERRIDES[leaf]) return TITLE_OVERRIDES[leaf];

  const navItem =
    DASHBOARD_NAV.find((item) => item.href === `/${leaf}` || item.href.endsWith(`/${leaf}`)) ??
    ADMIN_NAV.find((item) => item.href === `/${leaf}` || item.href.endsWith(`/${leaf}`));

  return navItem?.title;
}
