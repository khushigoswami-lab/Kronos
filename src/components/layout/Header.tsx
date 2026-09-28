"use client";

import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./ThemeToggle";
import { NotificationBell } from "./NotificationBell";
import { SeatLimitHeaderWarning } from "./SeatLimitHeaderWarning";
import { PptDownloadHeaderButton } from "@/components/ppt/PptDownloadHeaderButton";
import { useHeaderToolbarSlot } from "@/contexts/HeaderToolbarContext";

interface HeaderProps {
  title?: string;
  onMenuClick?: () => void;
  isSidebarOpen?: boolean;
}

export function Header({ title, onMenuClick, isSidebarOpen = false }: HeaderProps) {
  const { setSlot } = useHeaderToolbarSlot();

  return (
    <header className="min-h-16 bg-sidebar border-b border-border flex flex-wrap items-center px-3 sm:px-4 lg:px-6 transition-colors py-2 gap-x-3 gap-y-2">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden text-foreground shrink-0"
          onClick={onMenuClick}
          aria-expanded={isSidebarOpen}
          aria-controls="mobile-sidebar"
        >
          {isSidebarOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
          <span className="sr-only">
            {isSidebarOpen ? "Close menu" : "Open menu"}
          </span>
        </Button>

        {title && (
          <h1 className="text-sm sm:text-lg font-semibold text-foreground truncate max-w-[9rem] sm:max-w-[14rem] lg:max-w-[18rem]">
            {title}
          </h1>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto sm:ml-0 sm:order-last">
        <PptDownloadHeaderButton />
        <SeatLimitHeaderWarning />
        <NotificationBell />
        <ThemeToggle />
      </div>

      {/* Full-width row on mobile so page toolbars (stats, period, live) don't collide with chrome */}
      <div
        ref={setSlot}
        className="basis-full w-full min-w-0 flex items-center gap-2 sm:basis-auto sm:flex-1 sm:w-auto overflow-x-auto"
      />
    </header>
  );
}
