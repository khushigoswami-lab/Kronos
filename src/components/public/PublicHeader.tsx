"use client";

import { useState } from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { BarChart3, ArrowRight } from "lucide-react";

interface PublicHeaderProps {
  chapterName: string;
  token: string;
  slug?: string;
}

export function PublicHeader({ chapterName, token, slug }: PublicHeaderProps) {
  const [chapterLogoError, setChapterLogoError] = useState(false);

  const cleanChapterName = chapterName.replace(/^BNI\s+/i, "").trim();
  const homeHref = `/public/${slug || token}`;

  return (
    <header className="sticky top-0 z-30 w-full bg-card/90 backdrop-blur-md border-b border-border/80 shadow-2xs transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        {/* Left: Chapter Logo & Name */}
        <Link
          href={homeHref}
          className="group flex items-center gap-2.5 sm:gap-3 min-w-0 transition-opacity hover:opacity-95"
          title={`Back to ${cleanChapterName} Scoreboard`}
        >
          {!chapterLogoError ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="/images/chapter-logo.png"
              alt={`${cleanChapterName} Logo`}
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
                {cleanChapterName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-muted-foreground font-medium">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">Traffic Lights Scoreboard</span>
            </div>
          </div>
        </Link>

        {/* Right: Own your chapter CTA, Powered by TechnoDoc Logo & Theme Toggle */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
          <Link
            href="/signup"
            className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/90 bg-primary/10 hover:bg-primary/15 px-2.5 py-1 rounded-lg transition-colors border border-primary/20"
          >
            <span>Own your chapter</span>
            <ArrowRight className="w-3 h-3" />
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 sm:border-l sm:border-border/70 sm:pl-3">
            <span className="hidden sm:inline-block text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Powered by
            </span>
            <a
              href="https://technodoc.in"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center transition-opacity hover:opacity-85"
              aria-label="Powered by TechnoDoc Solutions"
              title="Powered by TechnoDoc Solutions"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="TechnoDoc Solutions"
                className="h-7 sm:h-8 w-auto object-contain rounded bg-white p-1 shadow-2xs border border-border/40 shrink-0 hover:scale-105 transition-transform"
              />
            </a>
          </div>

          <div className="h-5 w-px bg-border/70 hidden sm:block" aria-hidden="true" />

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
