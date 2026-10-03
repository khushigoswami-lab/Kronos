import { config } from "../config";
import { logger } from "../utils/logger";

const DEFAULT_POLL_INTERVAL_MS = 60_000;

type NotificationCounts = Readonly<{ claimed: number; sent: number; movedToReview: number }>;
type PollResult = Readonly<{ state: "SKIPPED" }> | Readonly<{ state: "FAILED" }> | Readonly<{ state: "PROCESSED" } & NotificationCounts>;
type FetchLike = (input: string, init: { method: "POST"; headers: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json?: () => Promise<unknown>;
}>;
type LogInfo = (message: string, fields: NotificationCounts) => void;
type LogWarn = (message: string, fields?: Readonly<{ status: number }>) => void;

function countsFromResponse(value: unknown): NotificationCounts | null {
  if (!value || typeof value !== "object") return null;
  const data = (value as { data?: unknown }).data;
  if (!data || typeof data !== "object") return null;
  const candidate = data as Partial<NotificationCounts>;
  if (![candidate.claimed, candidate.sent, candidate.movedToReview]
    .every((count) => typeof count === "number" && Number.isInteger(count) && count >= 0)) return null;
  return {
    claimed: candidate.claimed!,
    sent: candidate.sent!,
    movedToReview: candidate.movedToReview!,
  };
}

/**
 * A one-minute bounded caller for the main application's durable outbox. It
 * owns no provider state and only supplies worker machine authentication.
 */
export function createChapterProvisioningNotificationPoller(input: Readonly<{
  baseUrl: string;
  workerApiKey: string;
  fetchImpl: FetchLike;
  info: LogInfo;
  warn: LogWarn;
  intervalMs?: number;
}>): (nowMs?: number) => Promise<PollResult> {
  const intervalMs = input.intervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  if (!Number.isInteger(intervalMs) || intervalMs < 1) throw new Error("Notification polling interval must be positive.");
  let nextAllowedAt = 0;

  return async (nowMs = Date.now()) => {
    if (!input.workerApiKey) {
      input.warn("Chapter provisioning notification polling skipped: worker API key is unavailable");
      return { state: "SKIPPED" };
    }
    if (nowMs < nextAllowedAt) return { state: "SKIPPED" };
    nextAllowedAt = nowMs + intervalMs;

    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await input.fetchImpl(`${input.baseUrl.replace(/\/+$/, "")}/api/internal/chapter-provisioning/notifications`, {
        method: "POST",
        headers: { "x-api-key": input.workerApiKey },
      });
    } catch {
      input.warn("Chapter provisioning notification polling failed", { status: 0 });
      return { state: "FAILED" };
    }
    if (!response.ok) {
      input.warn("Chapter provisioning notification polling failed", { status: response.status });
      return { state: "FAILED" };
    }
    const payload = response.json ? await response.json().catch(() => null) : null;
    const counts = countsFromResponse(payload);
    if (!counts) {
      input.warn("Chapter provisioning notification polling failed", { status: response.status });
      return { state: "FAILED" };
    }
    input.info("Processed chapter provisioning notifications", counts);
    return { state: "PROCESSED", ...counts };
  };
}

export const pollChapterProvisioningNotifications = createChapterProvisioningNotificationPoller({
  baseUrl: config.api.baseUrl,
  workerApiKey: config.api.workerApiKey,
  fetchImpl: fetch,
  info: (message, fields) => logger.info(message, fields),
  warn: (message, fields) => fields ? logger.warn(message, fields) : logger.warn(message),
});
