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
    <header className="min-h-16 bg-sidebar border-b border-border flex items-center px-4 lg:px-6 transition-colors py-2 gap-3">
      <div className="flex items-center gap-3 min-w-0 shrink-0">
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
          <h1 className="text-base sm:text-lg font-semibold text-foreground truncate max-w-[10rem] sm:max-w-[14rem] lg:max-w-[18rem]">
            {title}
          </h1>
        )}
      </div>

      <div
        ref={setSlot}
        className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto"
      />

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <PptDownloadHeaderButton />
        <SeatLimitHeaderWarning />
        <NotificationBell />
        <ThemeToggle />
      </div>
    </header>
  );
}
