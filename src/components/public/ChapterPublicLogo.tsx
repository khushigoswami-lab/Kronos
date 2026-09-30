"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";

interface ChapterPublicLogoProps {
  chapterName: string;
  logoUrl?: string | null;
  className?: string;
}

export function ChapterPublicLogo({
  chapterName,
  logoUrl,
  className = "h-10 sm:h-12 w-auto max-w-[120px] sm:max-w-[150px] object-contain bg-white rounded-lg p-1 shadow-2xs border border-border/50 shrink-0",
}: ChapterPublicLogoProps) {
  const [failed, setFailed] = useState(false);
  const cleanName = chapterName.replace(/^BNI\s+/i, "").trim();

  if (!logoUrl || failed) {
    return (
      <div
        className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10 text-primary border border-primary/20 shrink-0"
        aria-hidden
      >
        <BarChart3 className="w-5 h-5" />
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={logoUrl}
      alt={`${cleanName} logo`}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
