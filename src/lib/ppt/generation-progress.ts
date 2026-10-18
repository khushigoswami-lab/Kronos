import type { GenerateProgress } from "@/hooks/usePptGenerationJob";

export type GenerationView = Pick<GenerateProgress, "phase" | "phaseLabel"> & Partial<GenerateProgress>;

/** Reject cleared, malformed and rolled-over calendar dates before binding a job. */
export function isPptMeetingDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function timestamp(value?: string | null): number | undefined {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Server duration survives refresh and background tabs. Never estimate completion. */
export function generationElapsed(view: GenerationView, now: number, observedAt: number): number {
  const start = timestamp(view.startedAt) ?? timestamp(view.createdAt) ?? view.submittedAtMs ?? observedAt;
  const end = timestamp(view.completedAt) ?? now;
  return Math.max(0, end - start);
}

const FAILURE_COPY: Readonly<Record<string, { reason: string; action: string }>> = {
  RENDER_FAILED: {
    reason: "A slide could not be built.",
    action: "Try Again. If it fails again, send the reference to support.",
  },
  ASSET_VALIDATION_FAILED: {
    reason: "Some photos or files for this deck are missing or unreadable.",
    action: "Check the warnings on the slides that use photos or videos, then Try Again.",
  },
  ARTIFACT_TOO_LARGE: {
    reason: "The finished deck is larger than the 5 GB limit.",
    action: "Remove large videos from slides, then Try Again.",
  },
  STORAGE_PRESSURE: {
    reason: "The server is short of storage space.",
    action: "Try again in a few minutes.",
  },
  PACKAGE_FAILED: {
    reason: "The deck was built but the download file could not be created.",
    action: "Try Again.",
  },
  BUNDLE_VALIDATION_FAILED: {
    reason: "The deck was built but the download file could not be created.",
    action: "Try Again.",
  },
  ARTIFACT_INVALID: {
    reason: "The deck was built but the download file could not be created.",
    action: "Try Again.",
  },
  WORKER_DISPATCH_FAILED: {
    reason: "The deck could not be started.",
    action: "Try Again.",
  },
  INTERRUPTED_TWICE: {
    reason: "The server restarted twice while building your deck.",
    action: "Try Again.",
  },
};

function failureDetail(view: GenerationView): string {
  // Legacy consumers supply the hook's already-sanitized public error without
  // a code. Server diagnostics are never used to construct that public field.
  if (!view.errorCode) return view.error || "Something went wrong while building your deck. Try Again.";
  if (view.errorCode === "HTTP_429") {
    return `Three decks are already waiting. Try again in ${view.retryAfterSeconds ?? 60} seconds (button enables itself).`;
  }
  if (["HTTP_502", "HTTP_503", "HTTP_504"].includes(view.errorCode ?? "")) {
    return "The deck service is temporarily unavailable. Try Again in a minute.";
  }
  const copy = FAILURE_COPY[view.errorCode ?? ""] ?? {
    reason: "Something went wrong while building your deck.",
    action: "Try Again.",
  };
  const reference = /^[0-9a-f]{8}/i.test(view.diagnosticId ?? "")
    ? ` Reference: ${view.diagnosticId!.slice(0, 8)}. Quote this if you ask for help.`
    : "";
  return `${copy.reason} ${copy.action}${reference}`;
}

// Spec 4.2 default range: 180s to 250s. No measured history is exposed here.
export function describeGeneration(view: GenerationView, elapsedMs: number, upperEstimateMs = 250_000) {
  if (view.phase === "error") {
    if (view.errorCode === "EXPIRED") return {
      headline: "This Deck Is No Longer Stored",
      detail: view.expiresAt
        ? `Decks are kept until ${new Date(view.expiresAt).toLocaleString()}. Build it again to get a new file.`
        : "Build it again to get a new file.",
    };
    return { headline: "We Couldn't Finish Your Deck", detail: failureDetail(view) };
  }
  if (view.phase === "done") return { headline: "Your Deck Is Ready", detail: "" };
  if (/reconnect/i.test(view.phaseLabel)) return {
    headline: "Reconnecting...",
    detail: "We lost contact with the server. Your deck is still being built here.",
  };
  if (view.isResuming) return {
    headline: "Checking Your Deck",
    detail: "Getting the latest status and build time from the server.",
  };
  if (elapsedMs > 1.3 * upperEstimateMs || elapsedMs > 360_000) return {
    headline: "Taking Longer Than Usual",
    detail: "Your deck is still being built. You can keep waiting or leave this page.",
  };
  if (view.isPreparing) return {
    headline: "Collecting Your Meeting Data",
    detail: "Reading members, roles and slide settings. This takes a few seconds.",
  };
  if (view.phase === "queued") return {
    headline: view.queuePosition === 1 ? "You're Next in Line"
      : view.queuePosition && view.queuePosition > 1
        ? `${view.queuePosition - 1} ${view.queuePosition === 2 ? "Deck" : "Decks"} Ahead of Yours` : "Queued",
    detail: view.queuePosition === 1
      ? "Another deck is being built. Yours starts as soon as it finishes."
      : "Decks are built one at a time.",
  };
  if (view.phase === "packaging") return {
    headline: "Saving Your File",
    detail: `Checking the file and adding linked PowerPoint files.${view.slidesCount ? ` ${view.slidesCount} slides.` : ""}`,
  };
  return {
    headline: "Building Your Slides",
    detail: "This is the longest step. Photos, logos and videos are added as each slide is built.",
  };
}
