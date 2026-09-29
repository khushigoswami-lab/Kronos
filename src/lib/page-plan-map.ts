import { prisma } from "@/lib/prisma";
import {
  CORE_PAGES,
  PAGE_OFF,
  PLAN_KEYS,
  PLAN_PAGES,
  type PageOff,
  type PagePlanValue,
  type PlanKey,
} from "@/lib/plans";
import { DASHBOARD_NAV } from "@/constants/routes";
import { getPlatformSettings } from "@/lib/billing-settings";

export { PAGE_OFF, type PageOff, type PagePlanValue };
export type PagePlanMap = Record<string, PagePlanValue>;

export function isPageOff(value: PagePlanValue | undefined): boolean {
  return value === PAGE_OFF;
}

export type ConfigurablePage = {
  href: string;
  title: string;
};

/** Pages Super Admin can assign to a module (or Core). */
export function listConfigurablePages(): ConfigurablePage[] {
  const fromNav = DASHBOARD_NAV.filter((item) => !item.superAdminOnly).map((item) => ({
    href: item.href,
    title: item.title,
  }));

  const extras: ConfigurablePage[] = [
    { href: "/reports", title: "Reports" },
    { href: "/post-meeting", title: "Post Meeting" },
    { href: "/billing", title: "Billing" },
  ];

  const seen = new Set(fromNav.map((p) => p.href));
  for (const extra of extras) {
    if (!seen.has(extra.href)) {
      fromNav.push(extra);
      seen.add(extra.href);
    }
  }
  return fromNav;
}

/** Seed map from code defaults (PLAN_PAGES + CORE_PAGES). */
export function buildDefaultPagePlanMap(): PagePlanMap {
  const map: PagePlanMap = {};
  for (const href of CORE_PAGES) {
    map[href] = null;
  }
  for (const key of PLAN_KEYS) {
    for (const href of PLAN_PAGES[key]) {
      map[href] = key;
    }
  }
  for (const page of listConfigurablePages()) {
    if (!(page.href in map)) {
      map[page.href] = null;
    }
  }
  // Hidden on Traffic Lights trial until Super Admin enables + maps to a module.
  map["/attendance"] = PAGE_OFF;
  map["/roles"] = PAGE_OFF;
  return map;
}

/** Merge stored overrides onto defaults. Unknown plan keys are ignored. */
export function mergePagePlanMap(overrides: unknown): PagePlanMap {
  const base = buildDefaultPagePlanMap();
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    return base;
  }
  const allowed = new Set<string>(PLAN_KEYS);
  for (const [href, value] of Object.entries(overrides as Record<string, unknown>)) {
    if (!href.startsWith("/")) continue;
    if (value === null) {
      base[href] = null;
      continue;
    }
    if (value === PAGE_OFF) {
      base[href] = PAGE_OFF;
      continue;
    }
    if (typeof value === "string" && allowed.has(value)) {
      base[href] = value as PlanKey;
    }
  }
  // Legacy Core for these → Off. Trial chapters only get the six default pages;
  // Super Admin re-enables by mapping to a subscribed module (not Core).
  if (base["/attendance"] === null) base["/attendance"] = PAGE_OFF;
  if (base["/roles"] === null) base["/roles"] = PAGE_OFF;
  return base;
}

export async function getPagePlanMap(): Promise<PagePlanMap> {
  const settings = await getPlatformSettings();
  return mergePagePlanMap(settings.pagePlanMap);
}

export async function savePagePlanMap(
  pagePlanMap: PagePlanMap,
  updatedBy: string
): Promise<PagePlanMap> {
  const merged = mergePagePlanMap(pagePlanMap);
  await prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", pagePlanMap: merged, updatedBy },
    update: { pagePlanMap: merged, updatedBy },
  });
  return merged;
}
