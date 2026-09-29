"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { DASHBOARD_NAV, ADMIN_NAV } from "@/constants/routes";
import { PLAN_PAGES } from "@/lib/plans";
import { useChapterContext } from "@/contexts/ChapterContext";
import { ChapterSelector } from "./ChapterSelector";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";
import { getVendorUrl } from "@/lib/branding";

const PPT_NAV_HREFS = new Set(PLAN_PAGES.ppt);

interface SidebarProps {
  onClose?: () => void;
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
  const [chapterPlanKeys, setChapterPlanKeys] = useState<string[] | null>(null);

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
      setChapterPlanKeys(null);
      return;
    }
    let cancelled = false;
    setChapterPlanKeys(null); // clear so we don't keep a previous chapter's keys
    fetch(`/api/chapters/${encodeURIComponent(chapterKey)}/plan-keys`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const keys = json?.data?.planKeys;
        setChapterPlanKeys(Array.isArray(keys) ? keys : []);
      })
      .catch(() => {
        if (!cancelled) setChapterPlanKeys([]);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterKey]);

  // Super Admin session has every plan key — never use that for Reports gating.
  const planKeys = isSuperAdmin
    ? (chapterPlanKeys ?? [])
    : (chapterPlanKeys ?? sessionPlanKeys);

  function requiredPlanForNav(href: string, fallback?: string): string | null | undefined {
    if (pagePlanMap && Object.prototype.hasOwnProperty.call(pagePlanMap, href)) {
      const mapped = pagePlanMap[href];
      // Explicit module or Off wins. Null ("Core" in admin) falls back to the
      // nav item's requiredPlan so Presentation pages stay gated by `ppt`.
      if (mapped === "off" || (typeof mapped === "string" && mapped.length > 0)) {
        return mapped;
      }
      return fallback ?? null;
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
          // Global Super Admin kill-switch — hide from every view including Super Admin.
          if (requiredPlanForNav(item.href) === "off") return false;
          // PPT Builder etc. — never shown to non-super-admins
          if (item.superAdminOnly && !isSuperAdmin) return false;
          // Presentation Suite pages always need active `ppt` for this chapter
          // (pagePlanMap cannot reassign them to Core / traffic-lights).
          if (PPT_NAV_HREFS.has(item.href) && !planKeys.includes("ppt")) return false;
          // Gate by the *chapter's* active modules (Super Admin included).
          const requiredPlan = requiredPlanForNav(item.href, item.requiredPlan);
          if (requiredPlan && requiredPlan !== "off" && !planKeys.includes(requiredPlan)) {
            return false;
          }
          // Operator only (e.g. Roles & Logins, Billing)
          if (item.operatorOnly && !isOperator) return false;
          // LT Member granular page permissions
          if (isLtMember && allowedPages.length > 0) {
            return allowedPages.includes(item.href);
          }
          // Designation-specific items (President Dashboard, Showrunner)
          if (item.requiredDesignations) {
            const hasDesignation = item.requiredDesignations.some((slug) =>
              userDesignations.includes(slug)
            );
            if (!hasDesignation && !isChapterAdmin && !isSuperAdmin) return false;
          }
          return true;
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
              if (requiredPlanForNav(item.href) === "off") return false;
              if (item.superAdminOnly && !isSuperAdmin) return false;
              if (item.operatorOnly && !isOperator) return false;
              if (item.superAdminOnly && isSuperAdmin) return true;
              if (PPT_NAV_HREFS.has(item.href) && !planKeys.includes("ppt")) return false;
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
