"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { PublicPinPrompt } from "./PublicPinPrompt";

interface PublicPinGateProps {
  pinRequired: boolean;
  token: string;
  chapterName: string;
  chapterLogoUrl?: string | null;
  children: React.ReactNode;
}

/** The server decides authorization. Refresh after verify-pin sets its signed cookie. */
export function PublicPinGate({
  pinRequired,
  token,
  chapterName,
  chapterLogoUrl,
  children,
}: PublicPinGateProps) {
  const router = useRouter();
  const handleUnlock = useCallback(() => {
    router.refresh();
  }, [router]);

  if (pinRequired) {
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
