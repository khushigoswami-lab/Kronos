"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { DASHBOARD_NAV, ADMIN_NAV } from "@/constants/routes";
import { ChapterSelector } from "./ChapterSelector";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";

interface SidebarProps {
  onClose?: () => void;
}

export function Sidebar({ onClose }: SidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-900 border-r dark:border-gray-800 transition-colors">
      {/* Logo */}
      <div className="flex items-center h-16 px-6 border-b dark:border-gray-800">
        <Link href="/traffic-lights" className="flex items-center gap-3">
          <div className="w-10 h-10 bg-bni-red rounded-full flex items-center justify-center">
            <span className="text-white font-bold text-sm">BNI</span>
          </div>
          <span className="font-semibold text-lg text-gray-900 dark:text-gray-100">
            TLR Tracker
          </span>
        </Link>
      </div>

      {/* Chapter Selector (Super Admin only) */}
      <ChapterSelector />

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="mb-4">
          <p className="px-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            Reports
          </p>
        </div>

        {DASHBOARD_NAV.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                isActive
                  ? "bg-bni-red text-white"
                  : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
              )}
            >
              <Icon className="h-5 w-5" />
              {item.title}
            </Link>
          );
        })}

        {/* Admin Section */}
        {isSuperAdmin && (
          <>
            <div className="pt-6 mb-4">
              <p className="px-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Administration
              </p>
            </div>

            {ADMIN_NAV.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                    isActive
                      ? "bg-bni-red text-white"
                      : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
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
      <div className="p-4 border-t dark:border-gray-800 space-y-3">
        {/* User Profile Dropdown */}
        <UserMenu variant="sidebar" />

        {/* Theme Toggle */}
        <div className="flex justify-center">
          <ThemeToggle variant="full" />
        </div>

        {/* Version Info */}
        <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
          BNI TLR Tracker v0.1.0
        </p>
      </div>
    </div>
  );
}
