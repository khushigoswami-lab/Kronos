"use client";

import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface HeaderProps {
  title?: string;
  onMenuClick?: () => void;
  isSidebarOpen?: boolean;
}

export function Header({ title, onMenuClick, isSidebarOpen = false }: HeaderProps) {
  return (
    <header className="h-16 bg-white dark:bg-gray-900 border-b dark:border-gray-800 flex items-center px-4 lg:px-6 transition-colors">
      <div className="flex items-center gap-4 flex-1">
        {/* Mobile menu button */}
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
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
          <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{title}</h1>
        )}
      </div>
    </header>
  );
}
