export const PLAN_KEYS = ["traffic-lights", "ppt", "reports"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_PAGES: Record<PlanKey, string[]> = {
  "traffic-lights": ["/traffic-lights", "/scoring-system"],
  ppt: ["/slide-manager", "/layouts", "/assignments", "/seating", "/president-dashboard", "/showrunner"],
  reports: ["/reports", "/post-meeting"],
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

/** True if `pathname` requires a plan (i.e. is not core) and, if so, which plan owns it.
 *  Optional `pagePlanMap` overrides the code defaults (Super Admin config). */
export function planForPath(
  pathname: string,
  pagePlanMap?: Record<string, PlanKey | null> | null
): PlanKey | null {
  let normalized = pathname;
  const parts = pathname.split("/");
  const knownPrefixes = new Set([
    "api",
    "admin",
    "login",
    "account",
    ...CORE_PAGES.map((p) => p.replace(/^\//, "")),
    ...Object.values(PLAN_PAGES).flat().map((p) => p.replace(/^\//, "")),
    ...Object.keys(pagePlanMap ?? {}).map((p) => p.replace(/^\//, "")),
  ]);

  if (parts.length >= 3 && !knownPrefixes.has(parts[1])) {
    normalized = "/" + parts.slice(2).join("/");
  }

  if (pagePlanMap) {
    let best: { href: string; plan: PlanKey | null } | null = null;
    for (const [href, plan] of Object.entries(pagePlanMap)) {
      if (normalized === href || normalized.startsWith(href + "/")) {
        if (!best || href.length > best.href.length) {
          best = { href, plan };
        }
      }
    }
    if (best) return best.plan;
  }

  for (const key of PLAN_KEYS) {
    if (PLAN_PAGES[key].some((p) => normalized === p || normalized.startsWith(p + "/"))) {
      return key;
    }
  }
  return null;
}
