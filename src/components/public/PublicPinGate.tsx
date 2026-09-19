"use client";

import { useState } from "react";
import { PublicPinPrompt } from "./PublicPinPrompt";

interface PublicPinGateProps {
  pinRequired: boolean;
  token: string;
  chapterName: string;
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
  children,
}: PublicPinGateProps) {
  const [unlocked, setUnlocked] = useState(!pinRequired);

  if (!unlocked) {
    return (
      <div className="w-full py-8 sm:py-12">
        <PublicPinPrompt
          token={token}
          chapterName={chapterName}
          onUnlock={() => setUnlocked(true)}
        />
      </div>
    );
  }

  return <>{children}</>;
}
