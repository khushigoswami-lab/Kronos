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
    <header className="h-16 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex items-center px-4 lg:px-6 transition-colors">
      <div className="flex items-center gap-4 flex-1">
        {/* Mobile menu button */}
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden text-gray-900 dark:text-white"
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
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{title}</h1>
        )}
      </div>
    </header>
  );
}
