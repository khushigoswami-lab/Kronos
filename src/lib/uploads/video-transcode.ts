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
      const response = await fetch(url, {
        cache: "no-store",
        signal: input.signal,
      });
      if (!response.ok) return null;
      const status = await response.json() as PublicVideoTranscodeStatus;
      if (status.status === "READY" || status.status === "SKIPPED" || status.status === "FAILED" || status.status === "STALE") {
        return status;
      }
    } catch (error) {
      if (input.signal?.aborted) return null;
      // A transient app/PPT restart is recoverable until the bounded deadline.
      console.warn("[profile-video] transcode receipt poll failed", error);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  }
  return null;
}
