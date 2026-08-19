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
  for (const key of PLAN_KEYS) {
    if (PLAN_PAGES[key].some((p) => pathname === p || pathname.startsWith(p + "/"))) {
      return key;
    }
  }
  return null;
}
