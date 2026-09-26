"use client";

import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./ThemeToggle";
import { NotificationBell } from "./NotificationBell";
import { SeatLimitHeaderWarning } from "./SeatLimitHeaderWarning";
import { PptDownloadHeaderButton } from "@/components/ppt/PptDownloadHeaderButton";

interface HeaderProps {
  title?: string;
  onMenuClick?: () => void;
  isSidebarOpen?: boolean;
}

export function Header({ title, onMenuClick, isSidebarOpen = false }: HeaderProps) {
  return (
    <header className="h-16 bg-sidebar border-b border-border flex items-center px-4 lg:px-6 transition-colors">
      <div className="flex items-center gap-4 flex-1">
        {/* Mobile menu button */}
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden text-foreground"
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
          <h1 className="text-base sm:text-lg font-semibold text-foreground truncate">
            {title}
          </h1>
        )}
      </div>
      <div className="flex items-center gap-3">
        <PptDownloadHeaderButton />
        <SeatLimitHeaderWarning />
        <NotificationBell />
        <ThemeToggle />
      </div>
    </header>
  );
}
