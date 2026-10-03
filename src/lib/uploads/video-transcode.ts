export type VideoTranscodeStatus =
  | "QUEUED"
  | "RETRYABLE"
  | "READY"
  | "SKIPPED"
  | "FAILED"
  | "STALE";

export interface VideoTranscodeReceipt {
  jobId: string;
  status: VideoTranscodeStatus;
  source_path: string;
  source_size: number;
  source_sha256: string;
  derived_path: string;
  derived_size: number | null;
  derived_sha256: string | null;
  attempts?: number;
  error?: string | null;
}

export interface PublicVideoTranscodeStatus {
  jobId: string;
  status: VideoTranscodeStatus;
  sourceUrl: string;
  derivedUrl?: string;
  retryable?: boolean;
}

// Receipt requests hash the immutable source again before returning a verified
// job or derivative. A supported 1 GiB upload can take several seconds for
// that read, so every owning caller shares this bounded budget instead of
// treating a valid source-bound job as unavailable after two seconds.
export const VIDEO_TRANSCODE_SERVICE_TIMEOUT_MS = 15_000;

export function isTransientVideoTranscodeStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/**
 * Use the same no-store, bounded request contract for Node route proxies and
 * browser receipt polling. The external abort remains authoritative, while
 * the local deadline ensures a stalled PPT request cannot outlive its caller.
 */
export async function fetchVideoTranscode(
  url: string,
  init: RequestInit = {},
  input: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = Math.max(1, input.timeoutMs ?? VIDEO_TRANSCODE_SERVICE_TIMEOUT_MS);
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  input.signal?.addEventListener("abort", abortFromCaller, { once: true });
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
    input.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export function publicVideoTranscodeStatusUrl(input: {
  token: string;
  memberId: string;
  sourceUrl: string;
  jobId: string;
}): string {
  const query = new URLSearchParams({
    memberId: input.memberId,
    sourceUrl: input.sourceUrl,
  });
  return `/api/public/${encodeURIComponent(input.token)}/upload/transcodes/${encodeURIComponent(input.jobId)}?${query}`;
}

export function publicVideoTranscodeFileUrl(input: {
  token: string;
  memberId: string;
  sourceUrl: string;
  jobId: string;
}): string {
  const query = new URLSearchParams({
    memberId: input.memberId,
    sourceUrl: input.sourceUrl,
  });
  return `/api/public/${encodeURIComponent(input.token)}/upload/transcodes/${encodeURIComponent(input.jobId)}/file?${query}`;
}

export async function waitForPublicVideoTranscode(input: {
  token: string;
  memberId: string;
  sourceUrl: string;
  jobId: string;
  signal?: AbortSignal;
  deadlineMs?: number;
  pollMs?: number;
}): Promise<PublicVideoTranscodeStatus | null> {
  const deadline = Date.now() + (input.deadlineMs ?? 30 * 60 * 1000);
  const delayMs = input.pollMs ?? 1_000;
  const url = publicVideoTranscodeStatusUrl(input);

  while (Date.now() < deadline && !input.signal?.aborted) {
    try {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      const response = await fetchVideoTranscode(url, {
        cache: "no-store",
      }, {
        signal: input.signal,
        timeoutMs: Math.min(VIDEO_TRANSCODE_SERVICE_TIMEOUT_MS, remainingMs),
      });
      if (!response.ok) {
        if (!isTransientVideoTranscodeStatus(response.status)) return null;
      } else {
        const status = await response.json() as PublicVideoTranscodeStatus;
        if (status.status === "READY" || status.status === "SKIPPED" || status.status === "FAILED" || status.status === "STALE") {
          return status;
        }
      }
    } catch (error) {
      if (input.signal?.aborted) return null;
      // A transient app/PPT restart is recoverable until the bounded deadline.
      if (Date.now() < deadline) {
        console.warn("[profile-video] transcode receipt poll failed", error);
      }
    }
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    await new Promise<void>((resolve) => setTimeout(resolve, Math.min(delayMs, remainingMs)));
  }
  return null;
}
