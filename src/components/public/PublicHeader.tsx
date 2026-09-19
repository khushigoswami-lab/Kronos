"use client";

import { useState } from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { BarChart3 } from "lucide-react";

interface PublicHeaderProps {
  chapterName: string;
  token: string;
  slug?: string;
}

export function PublicHeader({ chapterName, token, slug }: PublicHeaderProps) {
  const [chapterLogoError, setChapterLogoError] = useState(false);
  const [bniLogoError, setBniLogoError] = useState(false);

  const homeHref = `/public/${slug || token}`;

  return (
    <header className="sticky top-0 z-30 w-full bg-card/90 backdrop-blur-md border-b border-border/80 shadow-2xs transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        {/* Left: Chapter Logo & Name */}
        <Link
          href={homeHref}
          className="group flex items-center gap-2.5 sm:gap-3 min-w-0 transition-opacity hover:opacity-95"
          title={`Back to ${chapterName} Scoreboard`}
        >
          {!chapterLogoError ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="/images/chapter-logo.png"
              alt={`${chapterName} Logo`}
              className="h-10 sm:h-12 w-auto max-w-[120px] sm:max-w-[150px] object-contain bg-white rounded-lg p-1 shadow-2xs border border-border/50 shrink-0"
              onError={() => setChapterLogoError(true)}
            />
          ) : (
            <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10 text-primary border border-primary/20 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
          )}

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                {chapterName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-muted-foreground font-medium">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">Traffic Lights Scoreboard</span>
            </div>
          </div>
        </Link>

        {/* Right: BNI Official Logo & Theme Toggle */}
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {!bniLogoError && (
            <Link
              href={homeHref}
              className="flex items-center transition-opacity hover:opacity-90"
              title="BNI Official Portal"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/bni-logo.png"
                alt="BNI"
                className="h-8 sm:h-10 w-auto object-contain bg-white/95 dark:bg-white rounded px-1.5 py-0.5 shadow-2xs border border-border/40 shrink-0"
                onError={() => setBniLogoError(true)}
              />
            </Link>
          )}

          <div className="h-6 w-px bg-border/70 hidden sm:block" aria-hidden="true" />

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
