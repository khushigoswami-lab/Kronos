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
}

/**
 * XMLHttpRequest-based uploader so callers (videos) can render a real
 * progress bar. Mirrors the contract of `uploadFile`.
 */
export function uploadFileWithProgress({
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
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error("Network error"));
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
