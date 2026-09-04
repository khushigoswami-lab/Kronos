export const PLAN_KEYS = ["traffic-lights", "ppt", "reports"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_PAGES: Record<PlanKey, string[]> = {
  "traffic-lights": ["/traffic-lights", "/scoring-system"],
  ppt: ["/slide-manager", "/layouts", "/assignments", "/seating", "/president-dashboard", "/showrunner"],
  reports: ["/reports", "/performance-reports", "/post-meeting"],
};

/** Free/core pages — never gated, visible regardless of plan ownership. */
export const CORE_PAGES = [
  "/dashboard",
  "/members",
  "/settings",
  "/evolution",
  "/roles",
  "/billing",
  "/profile-reviews",
  "/attendance",
];

/** True if `pathname` requires a plan (i.e. is not core) and, if so, which plan owns it. */
export function planForPath(pathname: string): PlanKey | null {
  // Strip the /[chapterSlug] prefix if present for dashboard routes.
  // We assume dashboard routes are always of the form /[slug]/[page]
  // Note: /api/ and /admin/ are not dashboard routes, but we can safely
  // match against the last segment or just check if it ends with / includes.
  let normalized = pathname;
  const parts = pathname.split("/");
  // If the first segment is not a known page or system route, it's a chapterSlug prefix
  const knownPrefixes = new Set([
    "api",
    "admin",
    "login",
    "account",
    ...CORE_PAGES.map((p) => p.replace(/^\//, "")),
    ...Object.values(PLAN_PAGES).flat().map((p) => p.replace(/^\//, "")),
  ]);

  if (parts.length >= 3 && !knownPrefixes.has(parts[1])) {
    normalized = "/" + parts.slice(2).join("/");
  }

  for (const key of PLAN_KEYS) {
    if (PLAN_PAGES[key].some((p) => normalized === p || normalized.startsWith(p + "/"))) {
      return key;
    }
  }
  return null;
}
