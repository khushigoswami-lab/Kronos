"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { BniConnectBanner } from "@/components/bni-automation";
import { OverdueBanner } from "@/components/dashboard/OverdueBanner";
import { SeatLimitWarningBanner } from "@/components/dashboard/SeatLimitWarningBanner";
import { SeatLimitSessionGuard } from "@/components/account/SeatLimitSessionGuard";
import { useChapterContext } from "@/contexts/ChapterContext";
import { HeaderToolbarProvider } from "@/contexts/HeaderToolbarContext";
import { resolveDashboardPageTitle } from "@/lib/dashboard-page-title";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { selectedChapterId } = useChapterContext();
  const pathname = usePathname();
  const isFullBleed = pathname?.includes("/seating");
  const pageTitle = resolveDashboardPageTitle(pathname);

  return (
    <HeaderToolbarProvider>
      <div className="flex h-full overflow-hidden bg-background transition-colors">
        <SeatLimitSessionGuard />
        {/* Desktop Sidebar */}
        <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0">
          <Sidebar />
        </div>

        {/* Mobile Sidebar Overlay */}
        <div className="lg:hidden">
          <div
            className={cn(
              "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 ease-in-out",
              sidebarOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            )}
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-sidebar"
            className={cn(
              "fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out",
              sidebarOpen ? "translate-x-0" : "-translate-x-full"
            )}
          >
            <Sidebar onClose={() => setSidebarOpen(false)} />
          </div>
        </div>

        <div className="flex flex-col flex-1 min-h-0 lg:pl-64">
          <Header
            title={pageTitle}
            onMenuClick={() => setSidebarOpen((open) => !open)}
            isSidebarOpen={sidebarOpen}
          />
          <main
            className={cn(
              "flex-1 min-h-0",
              isFullBleed
                ? "overflow-hidden p-0 flex flex-col"
                : "overflow-y-auto p-4 lg:p-6 space-y-3"
            )}
          >
            <SeatLimitWarningBanner />
            <OverdueBanner />
            <BniConnectBanner chapterId={selectedChapterId} />
            {children}
          </main>
        </div>
      </div>
    </HeaderToolbarProvider>
  );
}
