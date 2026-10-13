"use client";

import { useEffect, useState } from "react";

/** m:ss for an elapsed duration; never negative. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

/**
 * Real elapsed time for a running PPT generation. It counts from the moment it
 * is shown (render it only while a job is working) and is deliberately not a
 * live region, so a screen reader is not interrupted every second; the stage
 * text next to it is the announced part.
 */
export function GenerationElapsed() {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      Elapsed {formatElapsed(elapsedMs)}. Keep this window open.
    </p>
  );
}
