"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PptDeckType } from "@/lib/ppt/deck-type";

// ── Types ────────────────────────────────────────────────────────

export type GeneratePhase =
  | "idle"
  | "preparing"
  | "rendering"
  | "downloading"
  | "starting_download"
  | "done"
  | "error";

export interface GenerateProgress {
  /** Current phase of the generate state-machine. */
  phase: GeneratePhase;
  /** Human-readable phase label, e.g. "Rendering slides". */
  phaseLabel: string;
  /** Bytes received so far during the streaming download phase. */
  receivedBytes: number;
  /** Expected total bytes (from Content-Length / X-Expected-Bytes). 0 if unknown. */
  expectedBytes: number;
  /** Total elapsed milliseconds since generate started. */
  elapsedMs: number;
  /** Milliseconds since the first byte of the download arrived (for ETA). 0 before that. */
  downloadElapsedMs: number;
  /** Optional error message when phase === "error". */
  error: string | null;
  /** Number of slides reported by the X-Slides-Generated header on success. */
  slidesGenerated: number;
  /** Whether the response signalled a multi-file bundle (X-Has-Bundle: 1). */
  hasBundle: boolean;
  /** Filename derived from Content-Disposition (or the fallback). */
  filename: string | null;
  /** Blob URL of the downloaded file — survives across renders so the caller
   *  can show a fallback download anchor if the auto-click was suppressed. */
  blobUrl: string | null;
}

export interface UsePptAutoGenerateOptions {
  /** API endpoint accepting POST with a JSON body and returning a binary stream. */
  url?: string;
  /** Filename to fall back to when the server omits Content-Disposition. */
  fallbackFilename?: string;
}

const DEFAULT_URL = "/api/ppt/auto-generate";
const DEFAULT_FILENAME = "BNI_Kronos_Meeting.pptx";

const PHASE_LABELS: Record<GeneratePhase, string> = {
  idle: "",
  preparing: "Preparing",
  rendering: "Rendering slides",
  downloading: "Downloading",
  starting_download: "Starting download",
  done: "Done",
  error: "Error",
};

const initialProgress: GenerateProgress = {
  phase: "idle",
  phaseLabel: "",
  receivedBytes: 0,
  expectedBytes: 0,
  elapsedMs: 0,
  downloadElapsedMs: 0,
  error: null,
  slidesGenerated: 0,
  hasBundle: false,
  filename: null,
  blobUrl: null,
};

// ── Helpers ──────────────────────────────────────────────────────

/**
 * Read a fetch Response body chunk-by-chunk, calling `onBytes` after each
 * chunk so callers can drive a progress indicator. Returns the final Blob.
 *
 * Mirrors the helper at src/app/(dashboard)/ppt-builder/page.tsx:117-148 —
 * the original implementation streams the ~MB-sized PPT download so the UI
 * can surface live progress instead of blocking on `await res.blob()`.
 */
export async function streamBinaryToBlob(
  res: Response,
  onBytes: (received: number, expected: number) => void,
): Promise<Blob> {
  // Prefer real Content-Length; fall back to server-provided estimate.
  // X-Expected-Bytes is emitted by the zip bundle route (which streams via
  // Transfer-Encoding: chunked and therefore has no Content-Length).
  const expected =
    Number(res.headers.get("Content-Length")) ||
    Number(res.headers.get("X-Expected-Bytes")) ||
    0;

  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const parts: BlobPart[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      // Copy into a fresh ArrayBuffer so BlobPart's type narrowing is
      // satisfied; slice() returns ArrayBuffer (not the SharedArrayBuffer-ish
      // ArrayBufferLike that the raw Uint8Array carries).
      parts.push(
        value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
      );
      received += value.byteLength;
      onBytes(received, expected);
    }
  }
  return new Blob(parts, {
    type: res.headers.get("Content-Type") || undefined,
  });
}

function formatMeetingDate(isoDate: string): string {
  // Convert YYYY-MM-DD into "DD Month YYYY" (the format expected by the
  // /api/ppt/auto-generate endpoint).
  const d = new Date(`${isoDate}T00:00:00`);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ── Hook ─────────────────────────────────────────────────────────

/**
 * Streaming generate state machine. Drives the auto-generate flow:
 *   idle → preparing → rendering → downloading → starting_download → done
 * On any thrown error we go to `error`. Caller passes a `meetingDate` in
 * YYYY-MM-DD form and a `weeklyMembers` array; the hook formats the date
 * to the "DD Month YYYY" string the API expects and POSTs the body.
 */
export function usePptAutoGenerate(opts: UsePptAutoGenerateOptions = {}) {
  const url = opts.url ?? DEFAULT_URL;
  const fallbackFilename = opts.fallbackFilename ?? DEFAULT_FILENAME;

  const [progress, setProgress] = useState<GenerateProgress>(initialProgress);
  const startMsRef = useRef<number | null>(null);
  const downloadStartMsRef = useRef<number | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Tick the elapsed-time counters every 500ms while a generate is in flight,
  // so the consumer can render a live "Rendering · 0:12" line.
  useEffect(() => {
    const isActive =
      progress.phase !== "idle" &&
      progress.phase !== "done" &&
      progress.phase !== "error";
    if (!isActive) return;
    const id = setInterval(() => {
      setProgress((prev) => {
        if (
          prev.phase === "idle" ||
          prev.phase === "done" ||
          prev.phase === "error"
        ) {
          return prev;
        }
        const now = Date.now();
        const elapsedMs = startMsRef.current ? now - startMsRef.current : 0;
        const downloadElapsedMs = downloadStartMsRef.current
          ? now - downloadStartMsRef.current
          : 0;
        return { ...prev, elapsedMs, downloadElapsedMs };
      });
    }, 500);
    return () => clearInterval(id);
  }, [progress.phase]);

  // Revoke any blob URL still held when the hook unmounts so we don't leak.
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const setPhase = useCallback((phase: GeneratePhase) => {
    setProgress((prev) => ({ ...prev, phase, phaseLabel: PHASE_LABELS[phase] }));
  }, []);

  const reset = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    startMsRef.current = null;
    downloadStartMsRef.current = null;
    setProgress(initialProgress);
  }, []);

  /** POST to the configured generate endpoint and stream the response. */
  const generate = useCallback(
    async (input: {
      /** ISO date string (YYYY-MM-DD). Hook formats it to "DD Month YYYY". */
      meetingDate: string;
      /** Optional weekly members list. Defaults to []. */
      weeklyMembers?: string[];
      /** Optional PPT deck subset to render. Defaults on the server when omitted. */
      deckType?: PptDeckType;
      sequenceId?: string;
    }) => {
      // Revoke previous blob URL so we don't leak on back-to-back generates.
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }

      startMsRef.current = Date.now();
      downloadStartMsRef.current = null;
      setProgress({
        ...initialProgress,
        phase: "preparing",
        phaseLabel: PHASE_LABELS.preparing,
      });

      try {
        setPhase("rendering");
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            meetingDate: formatMeetingDate(input.meetingDate),
            weeklyMembers: input.weeklyMembers ?? [],
            deckType: input.deckType,
            sequenceId: input.sequenceId,
          }),
        });

        if (!res.ok) {
          let detail = `HTTP ${res.status}`;
          try {
            const j = await res.json();
            detail = j.error || JSON.stringify(j);
          } catch {
            /* non-JSON error body — keep status code */
          }
          throw new Error(detail);
        }

        const disposition = res.headers.get("Content-Disposition") || "";
        const filenameMatch = /filename="?([^";]+)"?/.exec(disposition);
        const filename = filenameMatch?.[1] || fallbackFilename;
        const slidesGenerated = Number(res.headers.get("X-Slides-Generated")) || 0;
        const hasBundle = res.headers.get("X-Has-Bundle") === "1";

        setProgress((prev) => ({
          ...prev,
          phase: "downloading",
          phaseLabel: hasBundle ? "Downloading bundle" : "Downloading",
          filename,
          slidesGenerated,
          hasBundle,
        }));

        const blob = await streamBinaryToBlob(res, (received, expected) => {
          if (downloadStartMsRef.current === null) {
            downloadStartMsRef.current = Date.now();
          }
          setProgress((prev) => ({
            ...prev,
            receivedBytes: received,
            expectedBytes: expected > 0 ? expected : prev.expectedBytes,
          }));
        });

        setPhase("starting_download");
        const blobUrl = URL.createObjectURL(blob);
        blobUrlRef.current = blobUrl;

        // Trigger browser auto-download. The caller still gets the blob URL
        // back so it can render a visible "Download PPT" fallback link in
        // case the auto-click is suppressed (popup blocker, headless tab).
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();

        setProgress((prev) => ({
          ...prev,
          phase: "done",
          phaseLabel: PHASE_LABELS.done,
          blobUrl,
        }));
        return { filename, slidesGenerated, hasBundle, blobUrl };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setProgress((prev) => ({
          ...prev,
          phase: "error",
          phaseLabel: PHASE_LABELS.error,
          error: message,
        }));
        throw err;
      }
    },
    [url, fallbackFilename, setPhase],
  );

  const isGenerating =
    progress.phase !== "idle" &&
    progress.phase !== "done" &&
    progress.phase !== "error";

  return {
    progress,
    isGenerating,
    generate,
    reset,
  };
}
