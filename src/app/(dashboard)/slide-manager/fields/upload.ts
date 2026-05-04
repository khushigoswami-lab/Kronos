/**
 * Shared upload helper used by ImageUploadField, VideoUploadField, and the
 * per-row photo upload inside PersonListField. Wraps the
 * `POST /api/chapters/:chapterId/slide-content/:slideId/upload` route.
 */

export interface UploadFileInput {
  chapterId: string;
  slideId: string;
  fieldKey: string;
  file: File;
}

export interface UploadFileResult {
  fileUrl: string;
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
