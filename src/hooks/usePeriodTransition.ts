"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "scorecard-last-seen-period";
const STORAGE_TIMESTAMP_KEY = "scorecard-last-seen-period-ts";
const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

interface UsePeriodTransitionResult {
  /** The previous in-progress period the user last saw (null on first visit). */
  previousPeriod: string | null;
  /** Whether the banner should be shown. */
  shouldShow: boolean;
  /** Dismiss the banner (writes current period + timestamp to localStorage). */
  dismiss: () => void;
}

/**
 * R15 MR-D — Detects when the chapter's "current period" has rolled over since
 * the user's last visit. Uses localStorage (keyed per browser; works for both
 * unauthenticated public scorecards and chapter-admin pages — consistent UX,
 * no DB write needed).
 *
 * Auto-expires stale state after 14 days (clears stored value if older) so the
 * banner doesn't reappear on stale localStorage from months ago.
 */
export function usePeriodTransition(currentPeriod: string): UsePeriodTransitionResult {
  const [previousPeriod, setPreviousPeriod] = useState<string | null>(null);
  const [shouldShow, setShouldShow] = useState(false);
  // Hydration-safe: only read localStorage after mount.
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
    if (typeof window === "undefined") return;

    let storedPeriod = window.localStorage.getItem(STORAGE_KEY);
    const storedTsRaw = window.localStorage.getItem(STORAGE_TIMESTAMP_KEY);
    const storedTs = storedTsRaw ? parseInt(storedTsRaw, 10) : 0;

    // Expire stale storage.
    if (storedTs && Date.now() - storedTs > STALE_AFTER_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_TIMESTAMP_KEY);
      storedPeriod = null;
    }

    setPreviousPeriod(storedPeriod);

    if (storedPeriod && storedPeriod !== currentPeriod) {
      // Rollover detected — show the banner.
      setShouldShow(true);
    } else if (!storedPeriod) {
      // First visit (or expired) — silently set the baseline; no banner.
      window.localStorage.setItem(STORAGE_KEY, currentPeriod);
      window.localStorage.setItem(STORAGE_TIMESTAMP_KEY, Date.now().toString());
    }
  }, [currentPeriod]);

  const dismiss = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, currentPeriod);
      window.localStorage.setItem(STORAGE_TIMESTAMP_KEY, Date.now().toString());
    }
    setShouldShow(false);
  };

  // Guard against SSR mismatch — server renders shouldShow=false; client
  // takes over after mount.
  if (!hydrated) {
    return { previousPeriod: null, shouldShow: false, dismiss };
  }

  return { previousPeriod, shouldShow, dismiss };
}
