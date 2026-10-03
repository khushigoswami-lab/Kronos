/**
 * Shared upload helper used by ImageUploadField, VideoUploadField, and the
 * per-row photo upload inside PersonListField. Wraps the
 * `POST /api/chapters/:chapterId/slide-content/:slideId/upload` route.
 */

import { compressVideo, shouldCompress } from "./compress-video";
import {
  fetchVideoTranscode,
  isTransientVideoTranscodeStatus,
  VIDEO_TRANSCODE_SERVICE_TIMEOUT_MS,
} from "@/lib/uploads/video-transcode";

export interface UploadFileInput {
  chapterId: string;
  slideId: string;
  fieldKey: string;
  file: File;
}

export interface UploadFileResult {
  fileUrl: string;
  /** Immutable persisted /uploads source for video and all PPT rendering. */
  sourceFileUrl?: string;
  transcodeReceipt?: { jobId: string; status: string };
  filename?: string;
  /** Final size on disk (post-compression for pptx, post-transcode for video). */
  size?: number;
  /** Original upload size before any server-side compression. */
  originalSize?: number;
  /** True when the server's /transcode-video shrank the file in place. */
  transcoded?: boolean;
  /** True when the server's /compress-pptx shrank the file in place. */
  compressed?: boolean;
}

export interface SlideVideoTranscodeStatus {
  jobId: string;
  status: "QUEUED" | "RETRYABLE" | "READY" | "SKIPPED" | "FAILED" | "STALE";
  sourceFileUrl: string;
  previewUrl?: string;
}

/**
 * Poll the authenticated receipt for one bounded browser session. Callers
 * retain `sourceFileUrl` in configuration and use `previewUrl` only for a
 * current live preview, so PPT filesystem resolution never sees an API URL.
 */
export async function waitForSlideVideoTranscode(input: {
  chapterId: string;
  slideId: string;
  sourceFileUrl: string;
  jobId: string;
  signal?: AbortSignal;
  deadlineMs?: number;
  pollMs?: number;
}): Promise<SlideVideoTranscodeStatus | null> {
  const deadline = Date.now() + (input.deadlineMs ?? 30 * 60 * 1000);
  const pollMs = input.pollMs ?? 1_000;
  const query = new URLSearchParams({ sourceUrl: input.sourceFileUrl });
  const url = `/api/chapters/${encodeURIComponent(input.chapterId)}/slide-content/${encodeURIComponent(input.slideId)}/upload/transcodes/${encodeURIComponent(input.jobId)}?${query}`;
  while (Date.now() < deadline && !input.signal?.aborted) {
    try {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      const response = await fetchVideoTranscode(url, { cache: "no-store" }, {
        signal: input.signal,
        timeoutMs: Math.min(VIDEO_TRANSCODE_SERVICE_TIMEOUT_MS, remainingMs),
      });
      if (!response.ok) {
        if (!isTransientVideoTranscodeStatus(response.status)) return null;
      } else {
        const status = await response.json() as SlideVideoTranscodeStatus;
        if (["READY", "SKIPPED", "FAILED", "STALE"].includes(status.status)) return status;
      }
    } catch {
      if (input.signal?.aborted) return null;
    }
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    await new Promise<void>((resolve) => setTimeout(resolve, Math.min(pollMs, remainingMs)));
  }
  return null;
}

/**
 * Plain fetch-based uploader. Use for images (small, no progress needed).
 * Throws an Error with the server's response body as the message on non-2xx.
 */
export async function uploadFile({
  chapterId,
  slideId,
  fieldKey,
  file,
}: UploadFileInput): Promise<UploadFileResult> {
  const url = `/api/chapters/${encodeURIComponent(chapterId)}/slide-content/${encodeURIComponent(slideId)}/upload`;
  const form = new FormData();
  form.append("file", file);
  form.append("fieldKey", fieldKey);

  const res = await fetch(url, { method: "POST", body: form });
  if (!res.ok) {
    const body = await safeReadError(res);
    throw new Error(body);
  }
  return (await res.json()) as UploadFileResult;
}

export interface UploadFileWithProgressInput extends UploadFileInput {
  /** Called with 0–100 as the upload progresses. */
  onProgress?: (percent: number) => void;
  /** Optional ref out so the caller can abort the upload. */
  signal?: AbortSignal;
  /**
   * Called before each retry with the attempt number and max retries.
   * Use to display a "Retrying…" toast or similar UI feedback.
   */
  onRetry?: (info: { attempt: number; max: number }) => void;
}

// ──────────────────────────────────────────────────────────────
// Retry constants (C21 upload resilience)
// ──────────────────────────────────────────────────────────────

const MAX_RETRIES = 3;
const BACKOFF_MS: [number, number, number] = [1000, 2000, 4000];

const sleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

/**
 * Returns true for errors that are worth retrying:
 *  - NetworkError  — XHR onerror fired (e.g. connection reset mid-upload)
 *  - 502/503/504   — transient gateway / service-unavailable responses
 *
 * 4xx client errors are not retried (the server rejected the request for
 * a reason that won't change on retry).
 */
function isRetryableError(err: unknown): boolean {
  if (err && typeof err === "object") {
    if ((err as { name?: string }).name === "NetworkError") return true;
    const status = (err as { status?: number }).status;
    if (typeof status === "number" && [502, 503, 504].includes(status))
      return true;
  }
  return false;
}

/**
 * XMLHttpRequest-based uploader so callers (videos) can render a real
 * progress bar. Mirrors the contract of `uploadFile`.
 *
 * This is the raw XHR layer — call `uploadFileWithProgress` (below) which
 * wraps this with retry logic.
 */
function uploadFileWithProgressInner({
  chapterId,
  slideId,
  fieldKey,
  file,
  onProgress,
  signal,
}: UploadFileWithProgressInput): Promise<UploadFileResult> {
  return new Promise((resolve, reject) => {
    const url = `/api/chapters/${encodeURIComponent(chapterId)}/slide-content/${encodeURIComponent(slideId)}/upload`;
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);

    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable && e.total > 0) {
        const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadFileResult);
        } catch {
          reject(new Error("Invalid server response"));
        }
      } else {
        let msg = xhr.responseText || `Upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // keep raw text
        }
        const err = new Error(msg) as Error & { status: number };
        err.status = xhr.status;
        reject(err);
      }
    };
    xhr.onerror = () => {
      const err = new Error("Network error") as Error & { name: string };
      err.name = "NetworkError";
      reject(err);
    };
    xhr.onabort = () => reject(new Error("Upload aborted"));

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    const form = new FormData();
    form.append("file", file);
    form.append("fieldKey", fieldKey);
    xhr.send(form);
  });
}

/**
 * XMLHttpRequest-based uploader with automatic retry on transient errors.
 *
 * Retries up to MAX_RETRIES (3) times with exponential backoff (1s/2s/4s)
 * on NetworkError and HTTP 502/503/504. Client errors (4xx) are not retried.
 *
 * Calls `opts.onRetry({ attempt, max })` before each retry so the UI can
 * show a toast. Resets the progress bar to 0 on each retry via `onProgress(0)`.
 */
export async function uploadFileWithProgress(
  opts: UploadFileWithProgressInput,
): Promise<UploadFileResult> {
  let lastErr: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      opts.onRetry?.({ attempt, max: MAX_RETRIES });
      await sleep(BACKOFF_MS[attempt - 1]);
      opts.onProgress?.(0);
    }

    try {
      return await uploadFileWithProgressInner(opts);
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err)) throw err; // non-retryable: bail immediately
    }
  }

  throw lastErr;
}

// ──────────────────────────────────────────────────────────────
// N6: Client-side video compression (ffmpeg.wasm)
// ──────────────────────────────────────────────────────────────

const HARD_BODY_CAP_BYTES = 100 * 1024 * 1024; // Cloudflare Tunnel cap

export interface UploadVideoWithCompressionInput
  extends UploadFileWithProgressInput {
  /** Called repeatedly with 0–100 during the (optional) compression stage. */
  onCompressProgress?: (percent: number) => void;
  /**
   * Hint that the file is a video. When true AND the file exceeds the
   * 95 MB threshold AND the feature flag is on, the file is compressed
   * with ffmpeg.wasm before upload.
   */
  isVideo?: boolean;
}

/**
 * True iff client-side video compression is enabled. Set
 * `NEXT_PUBLIC_ENABLE_CLIENT_VIDEO_COMPRESS=false` in the env to disable
 * (instant rollback path).
 *
 * Inlined at build time by Next.js — the comparison happens in the bundle,
 * so this is essentially a compile-time constant in production.
 */
function isClientCompressionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_CLIENT_VIDEO_COMPRESS !== "false";
}

/**
 * Wrapper around `uploadFileWithProgress` that compresses videos > 95 MB
 * client-side before upload. Falls through to the plain uploader for
 * smaller files or when compression is disabled / unsupported.
 *
 * Two-stage progress UX:
 *   1. `onCompressProgress(0..100)` while ffmpeg.wasm encodes
 *   2. `onProgress(0..100)` while the resulting blob uploads
 *
 * On unsupported browsers (no SharedArrayBuffer, etc.) the helper throws
 * a user-readable message rather than silently bypassing the cap and
 * letting the upload fail at the edge.
 */
export async function uploadVideoWithCompression(
  opts: UploadVideoWithCompressionInput,
): Promise<UploadFileResult> {
  const file = opts.file;
  const needsCompression =
    opts.isVideo === true &&
    shouldCompress(file.size) &&
    isClientCompressionEnabled();

  if (!needsCompression) {
    return uploadFileWithProgress(opts);
  }

  let compressed: Blob;
  try {
    compressed = await compressVideo(file, {
      onProgress: opts.onCompressProgress,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "UNSUPPORTED_BROWSER") {
      throw new Error(
        "Files larger than 100 MB are not supported on this browser. " +
          "Please upload from a desktop with a recent version of Chrome, Firefox, or Edge.",
      );
    }
    throw err;
  }

  if (compressed.size > HARD_BODY_CAP_BYTES) {
    throw new Error(
      "Video is too long to fit under the 100 MB upload cap, even after compression. " +
        "Please trim the clip or split it into shorter segments before uploading.",
    );
  }

  // Wrap the compressed Blob in a File so the server still sees a sensible
  // filename and the FormData multipart boundary works the same way.
  const newName = file.name.replace(/\.[^.]+$/, "") + ".compressed.mp4";
  const newFile = new File([compressed], newName, { type: "video/mp4" });

  return uploadFileWithProgress({ ...opts, file: newFile });
}

async function safeReadError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `Upload failed (${res.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // not JSON
    }
    return text;
  } catch {
    return `Upload failed (${res.status})`;
  }
}
