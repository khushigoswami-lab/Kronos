export const PLAN_KEYS = ["traffic-lights", "ppt", "reports"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

/** Super Admin kill-switch — page hidden from every chapter view. */
export const PAGE_OFF = "off" as const;
export type PageOff = typeof PAGE_OFF;
export type PagePlanValue = PlanKey | null | PageOff;

export const PLAN_PAGES: Record<PlanKey, string[]> = {
  "traffic-lights": ["/traffic-lights", "/scoring-system"],
  ppt: [
    "/slide-manager",
    "/layouts",
    "/assignments",
    "/seating",
    "/president-dashboard",
    "/showrunner",
    "/profile-reviews",
    "/slide-rules",
  ],
  reports: ["/reports", "/post-meeting"],
};

/** Free/core pages always on for Traffic Lights trial (unless Super Admin sets Off). */
export const CORE_PAGES = [
  "/dashboard",
  "/members",
  "/settings",
  "/evolution",
  "/billing",
];

/**
 * Reports nav for a Traffic Lights–only (trial) chapter.
 * Extra pages stay hidden until Super Admin maps them to a subscribed module.
 */
export const TRIAL_DEFAULT_NAV_HREFS = [
  "/traffic-lights",
  "/evolution",
  "/scoring-system",
  "/members",
  "/settings",
  "/billing",
] as const;

function normalizePathname(
  pathname: string,
  pagePlanMap?: Record<string, PagePlanValue> | null
): string {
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
  return normalized;
}

function lookupPagePlanValue(
  pathname: string,
  pagePlanMap?: Record<string, PagePlanValue> | null
): PagePlanValue | undefined {
  if (!pagePlanMap) return undefined;
  const normalized = normalizePathname(pathname, pagePlanMap);
  let best: { href: string; value: PagePlanValue } | null = null;
  for (const [href, value] of Object.entries(pagePlanMap)) {
    if (normalized === href || normalized.startsWith(href + "/")) {
      if (!best || href.length > best.href.length) {
        best = { href, value };
      }
    }
  }
  return best?.value;
}

/** True when Super Admin toggled the page off for every chapter view. */
export function isPathOff(
  pathname: string,
  pagePlanMap?: Record<string, PagePlanValue> | null
): boolean {
  return lookupPagePlanValue(pathname, pagePlanMap) === PAGE_OFF;
}

/** True if `pathname` requires a plan (i.e. is not core) and, if so, which plan owns it.
 *  Optional `pagePlanMap` overrides the code defaults (Super Admin config).
 *  Returns null for core / ungated; never returns "off" (use isPathOff for that). */
export function planForPath(
  pathname: string,
  pagePlanMap?: Record<string, PagePlanValue> | null
): PlanKey | null {
  const mapped = lookupPagePlanValue(pathname, pagePlanMap);
  if (mapped === PAGE_OFF) return null;
  if (mapped !== undefined) return mapped;

  const normalized = normalizePathname(pathname, pagePlanMap);
  for (const key of PLAN_KEYS) {
    if (PLAN_PAGES[key].some((p) => normalized === p || normalized.startsWith(p + "/"))) {
      return key;
    }
  }
  return null;
}
