import {
  parsePptJobAdmission,
  parsePptJobStatus,
  type PptJobAdmission,
  type PptJobRequest,
  type PptJobStatus,
} from "./types";
import { canonicalPayloadJson } from "./fingerprint";

/**
 * Upper bound for the submit and status calls to ppt-service. Cloudflare cuts the
 * browser at ~100 s (HTTP 524), so a hung ppt-service must fail here first, as a
 * clean 504 the UI can explain. The download proxy streams large ZIPs and is
 * deliberately not bounded by this.
 */
export const PPT_JOB_REQUEST_TIMEOUT_MS = 60_000;

/** ppt-service did not answer a submit or status call within the timeout. */
export class PptJobTimeoutError extends Error {
  constructor() {
    super("PPT service did not respond in time");
    this.name = "PptJobTimeoutError";
  }
}

export class PptJobHttpError extends Error {
  readonly status: number;
  readonly retryAfter: number | null;

  constructor(message: string, status: number, retryAfter: number | null) {
    super(message);
    this.name = "PptJobHttpError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function serviceUrl(): string {
  const configured = process.env.PPT_SERVICE_URL?.trim();
  if (!configured) throw new Error("PPT_SERVICE_URL is not configured");
  return configured.replace(/\/+$/, "");
}

function isTimeoutAbort(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    (error as { name?: unknown }).name === "TimeoutError"
  );
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = PPT_JOB_REQUEST_TIMEOUT_MS): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (isTimeoutAbort(error)) throw new PptJobTimeoutError();
    throw error;
  }
}

function retryAfterSeconds(response: Response): number | null {
  const value = response.headers.get("Retry-After")?.trim();
  if (!value || !/^\d+$/.test(value)) return null;
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return JSON.parse(await response.text()) as unknown;
  } catch {
    throw new TypeError("Invalid PPT job response: response is not valid JSON");
  }
}

async function throwHttpError(response: Response): Promise<never> {
  let message = `PPT service request failed with HTTP ${response.status}`;
  try {
    const value = JSON.parse(await response.text()) as unknown;
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as Record<string, unknown>).error === "string" &&
      (value as Record<string, string>).error.length > 0
    ) {
      message = (value as Record<string, string>).error;
    }
  } catch {
    // Preserve the HTTP status even when the service returned a non-JSON body.
  }
  throw new PptJobHttpError(
    message,
    response.status,
    retryAfterSeconds(response),
  );
}

function serializeRequest(request: PptJobRequest): string {
  if (!Number.isSafeInteger(request.contractVersion) || request.contractVersion < 1) {
    throw new TypeError("PPT job contractVersion must be a positive safe integer");
  }
  if (
    request.payload === null ||
    typeof request.payload !== "object" ||
    Array.isArray(request.payload)
  ) {
    throw new TypeError("PPT job payload must be a plain object");
  }
  const payloadProto = Object.getPrototypeOf(request.payload);
  if (payloadProto !== Object.prototype && payloadProto !== null) {
    throw new TypeError("PPT job payload must be a plain object");
  }
  const payload = canonicalPayloadJson(request.payload);

  const attachments = request.attachments.map((attachment) => {
    if (!Number.isSafeInteger(attachment.size) || attachment.size < 0) {
      throw new TypeError("PPT attachment size must be a non-negative safe integer");
    }
    if (!/^(?:0|[1-9]\d*)$/.test(attachment.mtimeNs)) {
      throw new TypeError(
        "PPT attachment mtimeNs must be a canonical unsigned decimal integer",
      );
    }
    return [
      "{",
      `"member_name":${JSON.stringify(attachment.memberName)},`,
      `"source_path":${JSON.stringify(attachment.sourcePath)},`,
      `"size":${attachment.size},`,
      `"mtime_ns":${attachment.mtimeNs}`,
      "}",
    ].join("");
  });

  return [
    "{",
    `"fingerprint":${JSON.stringify(request.fingerprint)},`,
    `"chapter_id":${JSON.stringify(request.chapterId)},`,
    `"download_filename":${JSON.stringify(request.downloadFilename)},`,
    `"payload":${payload},`,
    `"attachments":[${attachments.join(",")}],`,
    `"contract_version":${request.contractVersion}`,
    "}",
  ].join("");
}

export async function submitPptJob(
  request: PptJobRequest,
): Promise<PptJobAdmission> {
  const response = await fetchWithTimeout(`${serviceUrl()}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: serializeRequest(request),
    cache: "no-store",
  });
  if (!response.ok) return throwHttpError(response);
  return parsePptJobAdmission(await responseJson(response));
}

export async function getPptJob(jobId: string, timeoutMs = PPT_JOB_REQUEST_TIMEOUT_MS): Promise<PptJobStatus> {
  const response = await fetchWithTimeout(`${serviceUrl()}/jobs/${encodeURIComponent(jobId)}`, {
    cache: "no-store",
  }, timeoutMs);
  if (!response.ok) return throwHttpError(response);
  return parsePptJobStatus(await responseJson(response));
}

export async function fetchPptJobDownload(
  jobId: string,
  requestHeaders: HeadersInit,
): Promise<Response> {
  const incoming = new Headers(requestHeaders);
  const forwarded = new Headers();
  const range = incoming.get("Range");
  const ifRange = incoming.get("If-Range");
  if (range !== null) forwarded.set("Range", range);
  if (ifRange !== null) forwarded.set("If-Range", ifRange);

  return fetch(
    `${serviceUrl()}/jobs/${encodeURIComponent(jobId)}/download`,
    { headers: forwarded, cache: "no-store" },
  );
}
