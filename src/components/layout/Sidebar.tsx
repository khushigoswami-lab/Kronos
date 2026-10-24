"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { DASHBOARD_NAV, ADMIN_NAV } from "@/constants/routes";
import { useChapterContext } from "@/contexts/ChapterContext";
import { ChapterSelector } from "./ChapterSelector";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";
import { getVendorUrl } from "@/lib/branding";
import { maySeeSettingsNavigation } from "@/lib/roles/settings-navigation";
import { hasShowrunnerGrant } from "@/lib/authorization/ppt-generate-access";
import type { PagePlanMap } from "@/lib/page-plan-map";

interface SidebarProps {
  onClose?: () => void;
}

export function maySeeDesignationNavItem(
  item: Pick<(typeof DASHBOARD_NAV)[number], "href" | "requiredDesignations">,
  options: {
    isLtMember: boolean;
    isChapterAdmin: boolean;
    isSuperAdmin: boolean;
    userDesignations: string[];
    allowedPages: string[];
  },
): boolean {
  const isOperator = options.isChapterAdmin || options.isSuperAdmin;
  if (
    item.requiredDesignations &&
    !isOperator &&
    !item.requiredDesignations.some((slug) => options.userDesignations.includes(slug))
  ) {
    return false;
  }
  const isShowrunner = hasShowrunnerGrant(options.allowedPages, options.userDesignations);
  const isShowrunnerAllowed = isShowrunner && (item.href === "/assignments" || item.href === "/profile-reviews");
  return !options.isLtMember || options.allowedPages.length === 0 || options.allowedPages.includes(item.href) || isShowrunnerAllowed;
}

export function Sidebar({ onClose }: SidebarProps) {
  const pathname = usePathname();
  const params = useParams();
  const { data: session } = useSession();
  const { selectedChapter, selectedChapterId } = useChapterContext();
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN";
  const isLtMember = session?.user?.role === "LT_MEMBER";
  const isOperator = isSuperAdmin || isChapterAdmin;
  const userDesignations = session?.user?.designations ?? [];
  const allowedPages = session?.user?.allowedPages ?? [];
  const sessionPlanKeys = session?.user?.planKeys ?? [];
  const pagePlanMap = session?.user?.pagePlanMap;

  /** Chapter-scoped keys so Super Admin sees the same Reports nav as the chapter. */
  const [chapterEntitlements, setChapterEntitlements] = useState<{ chapterKey: string; planKeys: string[]; isReference: boolean; pagePlanMap?: PagePlanMap | null } | null>(null);

  const currentChapterSlug =
    (params?.chapterSlug as string) ||
    selectedChapter?.slug ||
    session?.user?.chapterSlug;

  // Prefer id; fall back to URL slug so Super Admin fetches before chapter row loads.
  const chapterKey =
    selectedChapterId ||
    selectedChapter?.id ||
    (typeof currentChapterSlug === "string" && currentChapterSlug.length > 0
      ? currentChapterSlug
      : null);

  useEffect(() => {
    if (!chapterKey) {
      setChapterEntitlements(null);
      return;
    }
    let cancelled = false;
    setChapterEntitlements(null);
    fetch(`/api/chapters/${encodeURIComponent(chapterKey)}/plan-keys`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const keys = json?.data?.planKeys;
        const liveMap = json?.data?.pagePlanMap;
        setChapterEntitlements({
          chapterKey,
          planKeys: Array.isArray(keys) ? keys : [],
          isReference: Array.isArray(json?.data?.modules) && json.data.modules.some((module: { provenance?: string; state?: string }) => module.provenance === "REFERENCE" && module.state === "ACTIVE"),
          pagePlanMap: liveMap ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setChapterEntitlements({ chapterKey, planKeys: [], isReference: false, pagePlanMap: null });
      });
    return () => {
      cancelled = true;
    };
  }, [chapterKey, session?.user?.permissionRevision]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleUpdate = () => {
      if (!chapterKey) return;
      fetch(`/api/chapters/${encodeURIComponent(chapterKey)}/plan-keys`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          const keys = json?.data?.planKeys;
          const liveMap = json?.data?.pagePlanMap;
          setChapterEntitlements({
            chapterKey,
            planKeys: Array.isArray(keys) ? keys : [],
            isReference: Array.isArray(json?.data?.modules) && json.data.modules.some((module: { provenance?: string; state?: string }) => module.provenance === "REFERENCE" && module.state === "ACTIVE"),
            pagePlanMap: liveMap ?? null,
          });
        })
        .catch(() => {});
    };
    window.addEventListener("page-plan-map-updated", handleUpdate);
    return () => window.removeEventListener("page-plan-map-updated", handleUpdate);
  }, [chapterKey]);

  const live = chapterEntitlements?.chapterKey === chapterKey ? chapterEntitlements : null;
  const isSessionChapter = chapterKey === session?.user?.chapterId || chapterKey === session?.user?.chapterSlug;
  // A successful empty read or failed read is authoritative. Neither stale JWT
  // keys nor the previous chapter's response can repopulate expired modules.
  const planKeys = live?.planKeys ?? (!isSuperAdmin && isSessionChapter ? sessionPlanKeys : []);
  const isReferenceChapter = live?.isReference ?? (isSessionChapter && (session?.user?.moduleEntitlements?.some(module => module.provenance === "REFERENCE" && module.state === "ACTIVE") ?? false));
  const activePagePlanMap = live?.pagePlanMap ?? pagePlanMap;

  function requiredPlanForNav(href: string, fallback?: string): string | null | undefined {
    if (activePagePlanMap && Object.prototype.hasOwnProperty.call(activePagePlanMap, href)) {
      // Explicit Super Admin map always wins: module key, Core (null), or Off.
      return isReferenceChapter && activePagePlanMap[href] === "off" ? fallback : activePagePlanMap[href];
    }
    return fallback;
  }

  const defaultPage = (() => {
    if (isLtMember && allowedPages.length > 0) return allowedPages[0];
    if (requiredPlanForNav("/traffic-lights", "traffic-lights") === "off") return "/members";
    if (planKeys.includes("traffic-lights") || isSuperAdmin) return "/traffic-lights";
    return "/members";
  })();

  return (
    <div className="flex flex-col h-full bg-sidebar border-r border-sidebar-border transition-colors">
      {/* Logo */}
      <div className="flex items-center h-16 px-6 border-b border-sidebar-border">
        <Link
          href={
            currentChapterSlug
              ? `/${currentChapterSlug}${defaultPage}`
              : defaultPage
          }
          className="flex items-center gap-3"
        >
          <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center">
            <span className="text-primary-foreground font-bold text-sm">BNI</span>
          </div>
          <span className="font-semibold text-lg text-sidebar-foreground">
            TLR Tracker
          </span>
        </Link>
      </div>

      {/* Chapter Selector (Super Admin only) */}
      <ChapterSelector />

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="mb-4">
          <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Reports
          </p>
        </div>

        {DASHBOARD_NAV.filter((item) => {
          if (item.href === "/settings" && !maySeeSettingsNavigation(session?.user)) return false;
          // PPT Builder etc. — never shown to non-super-admins
          if (item.superAdminOnly && !isSuperAdmin) return false;
          if (item.operatorOnly && !isOperator) return false;
          if (item.billingRecovery) return isOperator;
          if (!isReferenceChapter && requiredPlanForNav(item.href) === "off") return false;
          // Gate only by pagePlanMap (Super Admin Plan Management) + chapter modules.
          const requiredPlan = requiredPlanForNav(item.href, item.requiredPlan);
          if (requiredPlan && requiredPlan !== "off" && !planKeys.includes(requiredPlan)) {
            return false;
          }
          // Operator only (e.g. Billing)
          return maySeeDesignationNavItem(item, {
            isLtMember,
            isChapterAdmin,
            isSuperAdmin,
            userDesignations,
            allowedPages,
          });
        }).map((item) => {
          // Pages marked rootLevel live outside (dashboard)/[chapterSlug] — no slug prefix
          const itemHref = (!item.rootLevel && currentChapterSlug) ? `/${currentChapterSlug}${item.href}` : item.href;
          const isActive = pathname === itemHref || pathname.startsWith(itemHref + "/");
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={itemHref}
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent"
              )}
            >
              <Icon className="h-5 w-5" />
              {item.title}
            </Link>
          );
        })}

        {/* Admin Section */}
        {isOperator && (
          <>
            <div className="pt-6 mb-4">
              <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Administration
              </p>
            </div>

            {ADMIN_NAV.filter((item) => {
              if (!isReferenceChapter && requiredPlanForNav(item.href) === "off") return false;
              if (item.superAdminOnly && !isSuperAdmin) return false;
              if (item.operatorOnly && !isOperator) return false;
              if (item.superAdminOnly && isSuperAdmin) return true;
              const requiredPlan = requiredPlanForNav(item.href, item.requiredPlan);
              if (requiredPlan && requiredPlan !== "off" && !planKeys.includes(requiredPlan)) {
                return false;
              }
              return true;
            }).map((item) => {
              const itemHref =
                !item.rootLevel && currentChapterSlug && !item.href.startsWith("/admin")
                  ? `/${currentChapterSlug}${item.href}`
                  : item.href;
              const isActive = pathname === itemHref || pathname.startsWith(itemHref + "/");
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={itemHref}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent"
                  )}
                >
                  <Icon className="h-5 w-5" />
                  {item.title}
                </Link>
              );
            })}
          </>
        )}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-sidebar-border space-y-3">
        {/* User Profile Dropdown */}
        <UserMenu variant="sidebar" />

        {/* Theme Toggle */}
        <div className="flex justify-center">
          <ThemeToggle variant="full" />
        </div>

        {/* Powered by */}
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium text-center">
            Powered by Technodoc Solutions
          </p>
          {(() => {
            const vendorUrl = getVendorUrl();
            const logo = (
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="Technodoc Solutions"
                className="h-8 w-auto object-contain bg-white rounded p-0.5 opacity-80 hover:opacity-100 transition-opacity"
              />
            );
            return vendorUrl ? (
              <a href={vendorUrl} target="_blank" rel="noopener noreferrer">
                {logo}
              </a>
            ) : (
              logo
            );
          })()}
        </div>
      </div>
    </div>
  );
}
