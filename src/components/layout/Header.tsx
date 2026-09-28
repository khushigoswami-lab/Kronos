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
  const shortTitle = title?.replace(/\s+Report$/i, "");

  return (
    <header className="min-h-14 sm:min-h-16 bg-sidebar border-b border-border flex flex-wrap items-center px-3 sm:px-4 lg:px-6 transition-colors py-2 gap-x-2 sm:gap-x-3 gap-y-2">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0 flex-1 sm:flex-none">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden text-foreground shrink-0 h-10 w-10"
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
          <h1 className="text-base sm:text-lg font-semibold text-foreground truncate min-w-0">
            <span className="sm:hidden">{shortTitle || title}</span>
            <span className="hidden sm:inline">{title}</span>
          </h1>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 sm:order-last">
        <PptDownloadHeaderButton />
        <SeatLimitHeaderWarning />
        <NotificationBell />
        <ThemeToggle />
      </div>

      {/* Desktop toolbar slot — hide entirely when empty so mobile chrome stays one row */}
      <div
        ref={setSlot}
        className="hidden empty:hidden sm:empty:hidden sm:flex sm:flex-1 sm:min-w-0 sm:items-center sm:gap-2 sm:overflow-x-auto"
      />
    </header>
  );
}
