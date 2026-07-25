"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { BniConnectBanner } from "@/components/bni-automation";
import { OverdueBanner } from "@/components/dashboard/OverdueBanner";
import { useChapterContext } from "@/contexts/ChapterContext";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { selectedChapterId } = useChapterContext();

  return (
    <div className="flex h-full overflow-hidden bg-background transition-colors">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0">
        <Sidebar />
      </div>

      {/* Mobile Sidebar Overlay */}
      <div className="lg:hidden">
        {/* Backdrop */}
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
        {/* Sidebar drawer */}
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

      {/* Mobile Menu Button */}
      <button
        onClick={() => setSidebarOpen(true)}
        className="lg:hidden fixed top-4 left-4 z-30 p-2 bg-card rounded-md shadow-lg border border-border"
        aria-label="Open menu"
      >
        <svg className="w-6 h-6 text-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Main Content */}
      <div className="flex flex-col flex-1 min-h-0 lg:pl-64">
        <main className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6 space-y-4">
          <OverdueBanner />
          <BniConnectBanner chapterId={selectedChapterId} />
          {children}
        </main>
      </div>
    </div>
  );
}
