"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";

interface ThemeToggleProps {
  showLabel?: boolean;
  variant?: "icon" | "full";
}

export function ThemeToggle({ showLabel = false, variant = "icon" }: ThemeToggleProps) {
  const { setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Prevent hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const isDark = resolvedTheme === "dark";

  if (!mounted) {
    return variant === "full" ? (
      <Button variant="outline" size="sm" disabled className="gap-2">
        <Sun className="h-4 w-4" aria-hidden="true" />
        <span>Theme</span>
      </Button>
    ) : (
      <Button variant="ghost" size="icon" disabled className="relative">
        <Sun className="h-5 w-5" aria-hidden="true" />
      </Button>
    );
  }

  if (variant === "full") {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={toggleTheme}
        className="gap-2 transition-colors duration-150"
        aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      >
        {isDark ? (
          <Moon className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sun className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isDark ? "Dark" : "Light"}</span>
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="relative transition-colors duration-150 hover:bg-gray-100 dark:hover:bg-gray-800"
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
    >
      <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" aria-hidden="true" />
      <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" aria-hidden="true" />
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
