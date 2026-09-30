"use client";

import { useState, useCallback } from "react";
import { PublicPinPrompt } from "./PublicPinPrompt";

function unlockStorageKey(token: string) {
  return `public-scoreboard-unlock:${token}`;
}

interface PublicPinGateProps {
  pinRequired: boolean;
  token: string;
  chapterName: string;
  chapterLogoUrl?: string | null;
  children: React.ReactNode;
}

/**
 * In-memory session PIN gate for public scoreboard routes.
 * Ensures that if a user refreshes the page, the state resets and prompts for the PIN,
 * while soft navigation between chapter ranking and member scorecards remains unlocked.
 */
export function PublicPinGate({
  pinRequired,
  token,
  chapterName,
  chapterLogoUrl,
  children,
}: PublicPinGateProps) {
  const storageKey = unlockStorageKey(token);
  const [unlocked, setUnlocked] = useState(() => {
    if (!pinRequired) return true;
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem(storageKey) === "1";
  });

  const handleUnlock = useCallback(() => {
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // ignore private mode / quota errors
    }
    setUnlocked(true);
  }, [storageKey]);

  if (!unlocked) {
    return (
      <div className="w-full py-8 sm:py-12">
        <PublicPinPrompt
          token={token}
          chapterName={chapterName}
          chapterLogoUrl={chapterLogoUrl}
          onUnlock={handleUnlock}
        />
      </div>
    );
  }

  return <>{children}</>;
}
