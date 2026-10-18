"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  parsePptJobAdmission,
  parsePptJobStatus,
  type PptJobWarning,
  type PptJobStatus,
  type PptJobSubmission,
} from "@/lib/ppt/jobs/types";

export type GeneratePhase =
  | "idle"
  | "queued"
  | "rendering"
  | "packaging"
  | "done"
  | "error";

export interface GenerateProgress {
  phase: GeneratePhase;
  phaseLabel: string;
  jobId: string | null;
  statusUrl: string | null;
  downloadUrl: string | null;
  filename: string | null;
  slidesCount: number;
  warnings: PptJobWarning[];
  error: string | null;
  // Optional so existing consumers and minimal progress mocks remain valid.
  isPreparing?: boolean;
  isResuming?: boolean;
  submittedAtMs?: number;
  createdAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
  queuePosition?: number | null;
  artifactSize?: number | null;
  errorCode?: string | null;
  diagnosticId?: string | null;
  canResume?: boolean;
  retryAfterSeconds?: number;
  retryAvailableAtMs?: number;
}

export interface SubmitPptGenerationJob {
  url: string;
  body: Record<string, unknown>;
  storageKey: string;
  chapterId?: string;
  meetingDate?: string;
}

export interface UsePptGenerationJobOptions {
  pollDelaysMs?: readonly number[];
  jitterRatio?: number;
  random?: () => number;
}

interface StoredPptJob {
  jobId: string;
  statusUrl: string;
  downloadUrl: string;
  chapterId: string;
  meetingDate: string;
}

type PublicPptJob = PptJobStatus & {
  statusUrl: string;
  downloadUrl: string;
};

type ReadyPptJob = PublicPptJob & {
  status: "READY";
  filename: string;
  slidesCount: number;
};

const POLL_DELAYS_MS = [1000, 1500, 2000, 3000, 5000] as const;

// A dropped connection or a gateway hiccup while a job is already running says
// nothing about the job itself. Keep polling through up to this many failed
// polls in a row (about a minute at the steady 5 s cadence) before reporting
// the service as unreachable. Any good response resets the count.
const MAX_CONSECUTIVE_POLL_FAILURES = 12;
const TRANSIENT_POLL_STATUSES: readonly number[] = [502, 503, 504, 522, 523, 524];

const INITIAL_PROGRESS: GenerateProgress = {
  phase: "idle",
  phaseLabel: "",
  jobId: null,
  statusUrl: null,
  downloadUrl: null,
  filename: null,
  slidesCount: 0,
  warnings: [],
  error: null,
};

class PublicPptError extends Error {
  constructor(message: string, readonly code?: string, readonly retryAfterSeconds?: number) { super(message); }
}
class InvalidPptResponseError extends Error {}

function invalidResponse(): never {
  throw new InvalidPptResponseError("Invalid PPT job response");
}

function sameOriginPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) invalidResponse();
  let parsed: URL;
  try {
    parsed = new URL(value, window.location.origin);
  } catch {
    invalidResponse();
  }
  if (parsed.origin !== window.location.origin) invalidResponse();
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function requirePublicJobUrls(
  jobId: string,
  chapterId: string,
  statusUrl: unknown,
  downloadUrl: unknown,
) {
  const parsedStatusUrl = sameOriginPath(statusUrl);
  const parsedDownloadUrl = sameOriginPath(downloadUrl);
  const chapterQuery = `?chapterId=${encodeURIComponent(chapterId)}`;
  if (
    parsedStatusUrl !== `/api/ppt/jobs/${jobId}${chapterQuery}` ||
    parsedDownloadUrl !== `/api/ppt/jobs/${jobId}/download${chapterQuery}`
  ) {
    invalidResponse();
  }
  return { statusUrl: parsedStatusUrl, downloadUrl: parsedDownloadUrl };
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    invalidResponse();
  }
  return value as Record<string, unknown>;
}

function parsePublicStatus(value: unknown): PublicPptJob {
  const record = requireRecord(value);
  const { statusUrl, downloadUrl, ...statusValue } = record;
  let status: PptJobStatus;
  try {
    status = parsePptJobStatus(statusValue);
  } catch {
    invalidResponse();
  }
  return {
    ...status,
    ...requirePublicJobUrls(status.jobId, status.chapterId, statusUrl, downloadUrl),
  };
}

function parsePublicAdmission(value: unknown): PptJobSubmission {
  const record = requireRecord(value);
  const { statusUrl, downloadUrl, ...admissionValue } = record;
  let admission;
  try {
    admission = parsePptJobAdmission(admissionValue);
  } catch {
    invalidResponse();
  }
  return {
    ...admission,
    ...requirePublicJobUrls(
      admission.jobId,
      admission.chapterId,
      statusUrl,
      downloadUrl,
    ),
  };
}

function parseStoredJob(value: string): StoredPptJob {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    invalidResponse();
  }
  const record = requireRecord(parsed);
  const keys = Object.keys(record).sort();
  const expected = ["chapterId", "downloadUrl", "jobId", "meetingDate", "statusUrl"];
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    invalidResponse();
  }
  if (
    typeof record.jobId !== "string" ||
    typeof record.chapterId !== "string" ||
    typeof record.meetingDate !== "string"
  ) {
    invalidResponse();
  }
  const urls = requirePublicJobUrls(
    record.jobId,
    record.chapterId,
    record.statusUrl,
    record.downloadUrl,
  );
  return {
    jobId: record.jobId,
    chapterId: record.chapterId,
    meetingDate: record.meetingDate,
    ...urls,
  };
}

// Keep the service's public failure reasons without forwarding diagnostic text.
const PUBLIC_FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  ASSET_VALIDATION_FAILED: "Presentation assets are unavailable.",
  ARTIFACT_TOO_LARGE: "Generated presentation bundle exceeds the storage limit.",
  STORAGE_PRESSURE: "Presentation generation failed because storage is unavailable.",
  BUNDLE_VALIDATION_FAILED: "Presentation bundle could not be created.",
  RENDER_FAILED: "Presentation generation failed.",
  PACKAGE_FAILED: "Presentation generation failed.",
  ARTIFACT_INVALID: "Generated presentation artifact is unavailable.",
  INTERRUPTED_TWICE: "Presentation generation was interrupted twice.",
  WORKER_DISPATCH_FAILED: "Presentation generation could not start.",
};

function retryAfterMessage(response: Response): string {
  const retryAfter = response.headers.get("Retry-After")?.trim();
  if (retryAfter && /^\d+$/.test(retryAfter)) {
    const seconds = Number(retryAfter);
    return `PPT generation queue is full. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }
  return "PPT generation queue is full. Please try again shortly.";
}

function responseError(response: Response): PublicPptError {
  if (response.status === 429) {
    const value = response.headers.get("Retry-After")?.trim();
    const parsed = value && /^\d+$/.test(value) ? Number(value)
      : value ? Math.ceil((Date.parse(value) - Date.now()) / 1000) : NaN;
    const seconds = Number.isFinite(parsed) ? Math.max(0, parsed) : 60;
    return new PublicPptError(retryAfterMessage(response), "HTTP_429", seconds);
  }
  if (response.status === 400) return new PublicPptError("PPT generation request was rejected.");
  if (response.status === 401) return new PublicPptError("Your session has expired. Please sign in again.");
  if (response.status === 403) return new PublicPptError("You do not have access to this PPT job.");
  if (response.status === 404) {
    return new PublicPptError(
      "This PPT generation job is no longer available. Please generate it again.",
    );
  }
  if (response.status === 410) {
    return new PublicPptError(
      "This PPT generation job has expired. Please generate it again.",
      "EXPIRED",
    );
  }
  if (response.status === 507) return new PublicPptError("PPT job storage is unavailable. Please try again later.", "STORAGE_PRESSURE");
  if ([502, 503, 504, 522, 523, 524].includes(response.status)) {
    return new PublicPptError("PPT service is temporarily unavailable. Please try again.", [502, 503, 504].includes(response.status) ? `HTTP_${response.status}` : undefined);
  }
  return new PublicPptError(`PPT service returned an unexpected response (HTTP ${response.status}).`, `HTTP_${response.status}`);
}

function visiblePhase(job: PublicPptJob): Pick<GenerateProgress, "phase" | "phaseLabel"> {
  if (job.status === "QUEUED") return { phase: "queued", phaseLabel: "Queued" };
  if (job.status === "RUNNING") {
    return /packag|bundl|archiv|zip/i.test(job.phase)
      ? { phase: "packaging", phaseLabel: "Packaging" }
      : { phase: "rendering", phaseLabel: "Rendering" };
  }
  if (job.status === "READY") return { phase: "done", phaseLabel: "Ready" };
  return { phase: "error", phaseLabel: "Error" };
}

function progressFromJob(job: PublicPptJob): GenerateProgress {
  return {
    ...visiblePhase(job),
    jobId: job.jobId,
    statusUrl: job.statusUrl,
    downloadUrl: job.status === "READY" ? job.downloadUrl : null,
    filename: job.filename,
    slidesCount: job.slidesCount ?? 0,
    warnings: job.warnings ?? [],
    error: null,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    expiresAt: job.expiresAt,
    queuePosition: job.queuePosition,
    artifactSize: job.artifactSize,
    errorCode: job.status === "EXPIRED" ? "EXPIRED" : job.error?.code,
    diagnosticId: job.error?.diagnosticId,
  };
}

function isReady(job: PublicPptJob): job is ReadyPptJob {
  return job.status === "READY" && job.filename !== null && job.slidesCount !== null;
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(done, Math.max(0, ms));
    function done() {
      signal.removeEventListener("abort", aborted);
      resolve();
    }
    function aborted() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", aborted, { once: true });
  });
}

function waitUntilVisible(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  if (document.visibilityState !== "hidden") return Promise.resolve();
  return new Promise((resolve, reject) => {
    function cleanup() {
      document.removeEventListener("visibilitychange", changed);
      signal.removeEventListener("abort", aborted);
    }
    function changed() {
      if (document.visibilityState === "hidden") return;
      cleanup();
      resolve();
    }
    function aborted() {
      cleanup();
      reject(signal.reason);
    }
    document.addEventListener("visibilitychange", changed);
    signal.addEventListener("abort", aborted, { once: true });
  });
}

function jitteredDelay(base: number, ratio: number, random: () => number): number {
  const boundedRatio = Math.max(0, Math.min(1, ratio));
  return base * (1 + (random() * 2 - 1) * boundedRatio);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function usePptGenerationJob(options: UsePptGenerationJobOptions = {}) {
  const pollDelaysMs = options.pollDelaysMs ?? POLL_DELAYS_MS;
  const jitterRatio = options.jitterRatio ?? 0.1;
  const random = options.random ?? Math.random;
  const [progress, setProgress] = useState<GenerateProgress>(INITIAL_PROGRESS);
  const controllerRef = useRef<AbortController | null>(null);
  const operationRef = useRef(0);
  const storageKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const lastInputRef = useRef<SubmitPptGenerationJob | null>(null);
  const pendingSubmitRef = useRef<{ key: string; promise: Promise<ReadyPptJob> } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      operationRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const beginOperation = useCallback((storageKey: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    storageKeyRef.current = storageKey;
    const operation = ++operationRef.current;
    return { controller, operation };
  }, []);

  const isCurrent = useCallback(
    (operation: number) => mountedRef.current && operationRef.current === operation,
    [],
  );

  const requireCurrent = useCallback((operation: number, signal: AbortSignal) => {
    if (signal.aborted || !isCurrent(operation)) {
      throw signal.reason ?? new DOMException("Operation aborted", "AbortError");
    }
  }, [isCurrent]);

  const removeStored = useCallback((storageKey: string) => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Storage availability must not affect the server-side job lifecycle.
    }
  }, []);

  const removeStoredIfMatching = useCallback((storageKey: string, jobId: string) => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null && parseStoredJob(raw).jobId === jobId) {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // A missing, malformed, or newer record is not this terminal job.
    }
  }, []);

  const setError = useCallback((message: string, operation: number, code?: string, retryAfterSeconds?: number) => {
    if (!isCurrent(operation)) return;
    setProgress((previous) => ({
      ...previous,
      phase: "error",
      phaseLabel: "Error",
      error: message,
      errorCode: code,
      retryAfterSeconds,
      retryAvailableAtMs: retryAfterSeconds === undefined ? undefined : Date.now() + retryAfterSeconds * 1000,
      isPreparing: false,
      isResuming: false,
    }));
  }, [isCurrent]);

  const pollUntilTerminal = useCallback(async (
    stored: StoredPptJob,
    storageKey: string,
    signal: AbortSignal,
    operation: number,
  ): Promise<PublicPptJob> => {
    const delayFor = (attempt: number) => {
      const index = Math.min(attempt, Math.max(0, pollDelaysMs.length - 1));
      const base = pollDelaysMs[index] ?? POLL_DELAYS_MS[POLL_DELAYS_MS.length - 1];
      return jitteredDelay(base, jitterRatio, random);
    };
    let consecutiveFailures = 0;
    // Returns normally while the failure is still within budget.
    const tolerateBlip = async (attempt: number, failure: unknown) => {
      consecutiveFailures += 1;
      if (consecutiveFailures > MAX_CONSECUTIVE_POLL_FAILURES) throw failure;
      setProgress((previous) => (
        isCurrent(operation) ? { ...previous, phaseLabel: "Reconnecting" } : previous
      ));
      await abortableDelay(delayFor(attempt), signal);
    };
    for (let attempt = 0; ; attempt += 1) {
      await waitUntilVisible(signal);
      let response: Response;
      try {
        response = await fetch(stored.statusUrl, { cache: "no-store", signal });
      } catch (error) {
        if (isAbort(error)) throw error;
        requireCurrent(operation, signal);
        await tolerateBlip(attempt, error);
        continue;
      }
      requireCurrent(operation, signal);
      if (TRANSIENT_POLL_STATUSES.includes(response.status)) {
        await tolerateBlip(attempt, responseError(response));
        continue;
      }
      if (response.status !== 200) {
        if (response.status === 404 || response.status === 410) {
          removeStoredIfMatching(storageKey, stored.jobId);
        }
        throw responseError(response);
      }
      let job: PublicPptJob;
      try {
        job = parsePublicStatus(await response.json());
      } catch (error) {
        // A dropped response body is also a network blip, not a failed deck.
        if (error instanceof TypeError) {
          await tolerateBlip(attempt, error);
          continue;
        }
        if (error instanceof InvalidPptResponseError) throw error;
        invalidResponse();
      }
      requireCurrent(operation, signal);
      consecutiveFailures = 0;
      if (
        job.jobId !== stored.jobId ||
        job.chapterId !== stored.chapterId ||
        job.statusUrl !== stored.statusUrl ||
        job.downloadUrl !== stored.downloadUrl
      ) {
        invalidResponse();
      }
      setProgress((previous) => ({ ...progressFromJob(job), canResume: previous.canResume }));
      if (["READY", "FAILED", "EXPIRED"].includes(job.status)) {
        requireCurrent(operation, signal);
        return job;
      }
      await abortableDelay(delayFor(attempt), signal);
    }
  }, [isCurrent, jitterRatio, pollDelaysMs, random, removeStoredIfMatching, requireCurrent]);

  const finishTerminal = useCallback((
    job: PublicPptJob,
    storageKey: string,
    operation: number,
    signal: AbortSignal,
  ): ReadyPptJob => {
    requireCurrent(operation, signal);
    if (isReady(job)) {
      setProgress((previous) => ({ ...progressFromJob(job), canResume: previous.canResume }));
      return job;
    }
    removeStoredIfMatching(storageKey, job.jobId);
    const fallback = job.status === "EXPIRED"
      ? "This PPT generation job has expired. Please generate it again."
      : "PPT generation failed. Please try again.";
    const publicReason = job.status === "FAILED" && job.error
      ? Object.hasOwn(PUBLIC_FAILURE_MESSAGES, job.error.code) && PUBLIC_FAILURE_MESSAGES[job.error.code]
      : null;
    throw new PublicPptError(publicReason ? `${publicReason} Please try again.` : fallback, job.status === "EXPIRED" ? "EXPIRED" : job.error?.code);
  }, [removeStoredIfMatching, requireCurrent]);

  const handleError = useCallback((error: unknown, operation: number, signal: AbortSignal) => {
    requireCurrent(operation, signal);
    if (isAbort(error)) throw error;
    const message = error instanceof PublicPptError
      ? error.message
      : error instanceof InvalidPptResponseError
        ? "PPT service returned an invalid response. Please try again."
        : "Unable to reach the PPT service. Please try again.";
    setError(message, operation, error instanceof PublicPptError ? error.code : undefined, error instanceof PublicPptError ? error.retryAfterSeconds : undefined);
    throw new PublicPptError(message);
  }, [requireCurrent, setError]);

  const submitJob = useCallback(async (input: SubmitPptGenerationJob): Promise<ReadyPptJob> => {
    const { controller, operation } = beginOperation(input.storageKey);
    if (isCurrent(operation)) {
      setProgress({ ...INITIAL_PROGRESS, phase: "queued", phaseLabel: "Queued", isPreparing: true, submittedAtMs: Date.now() });
    }
    try {
      const response = await fetch(input.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.body),
        signal: controller.signal,
      });
      requireCurrent(operation, controller.signal);
      if (response.status !== 202) throw responseError(response);
      let admission: PptJobSubmission;
      try {
        admission = parsePublicAdmission(await response.json());
      } catch (error) {
        if (error instanceof InvalidPptResponseError) throw error;
        invalidResponse();
      }
      requireCurrent(operation, controller.signal);
      const stored: StoredPptJob = {
        jobId: admission.jobId,
        statusUrl: admission.statusUrl,
        downloadUrl: admission.downloadUrl,
        chapterId: input.chapterId ?? admission.chapterId,
        meetingDate: input.meetingDate ?? "",
      };
      if (stored.chapterId !== admission.chapterId) invalidResponse();
      let canResume = false;
      try {
        localStorage.setItem(input.storageKey, JSON.stringify(stored));
        canResume = true;
      } catch {
        // Continue the admitted server job if storage is unavailable.
      }
      if (isCurrent(operation)) setProgress({ ...progressFromJob(admission), canResume });
      const terminal = ["READY", "FAILED", "EXPIRED"].includes(admission.status)
        ? admission
        : await pollUntilTerminal(stored, input.storageKey, controller.signal, operation);
      requireCurrent(operation, controller.signal);
      return finishTerminal(terminal, input.storageKey, operation, controller.signal);
    } catch (error) {
      return handleError(error, operation, controller.signal);
    }
  }, [beginOperation, finishTerminal, handleError, isCurrent, pollUntilTerminal, requireCurrent]);

  const submit = useCallback((input: SubmitPptGenerationJob): Promise<ReadyPptJob> => {
    const pending = pendingSubmitRef.current;
    if (pending?.key === input.storageKey && !controllerRef.current?.signal.aborted) return pending.promise;
    lastInputRef.current = input;
    const promise = submitJob(input).finally(() => {
      if (pendingSubmitRef.current?.promise === promise) pendingSubmitRef.current = null;
    });
    pendingSubmitRef.current = { key: input.storageKey, promise };
    return promise;
  }, [submitJob]);

  const retry = useCallback(() => lastInputRef.current
    ? submit(lastInputRef.current)
    : Promise.resolve(null), [submit]);

  const resume = useCallback(async (storageKey: string, scope?: { chapterId: string; meetingDate: string }): Promise<ReadyPptJob | null> => {
    const { controller, operation } = beginOperation(storageKey);
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      // Treat unavailable local storage as no resumable job.
    }
    if (raw === null) {
      if (isCurrent(operation)) setProgress(INITIAL_PROGRESS);
      return null;
    }
    try {
      const stored = parseStoredJob(raw);
      if (scope && (stored.chapterId !== scope.chapterId || stored.meetingDate !== scope.meetingDate)) invalidResponse();
      if (isCurrent(operation)) {
        // The stored pointer proves identity, not the current stage or start
        // time. Wait for server metadata rather than implying a fresh queue.
        setProgress({ ...INITIAL_PROGRESS, phase: "rendering", phaseLabel: "Checking", isResuming: true, jobId: stored.jobId, statusUrl: stored.statusUrl, canResume: true });
      }
      const terminal = await pollUntilTerminal(stored, storageKey, controller.signal, operation);
      requireCurrent(operation, controller.signal);
      return finishTerminal(terminal, storageKey, operation, controller.signal);
    } catch (error) {
      requireCurrent(operation, controller.signal);
      if (error instanceof InvalidPptResponseError) removeStored(storageKey);
      return handleError(error, operation, controller.signal);
    }
  }, [beginOperation, finishTerminal, handleError, isCurrent, pollUntilTerminal, removeStored, requireCurrent]);

  // Detach a chapter's view without forgetting its resumable server job.
  const clearProgress = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    operationRef.current += 1;
    storageKeyRef.current = null;
    lastInputRef.current = null;
    pendingSubmitRef.current = null;
    if (mountedRef.current) setProgress(INITIAL_PROGRESS);
  }, []);

  const reset = useCallback(() => {
    const storageKey = storageKeyRef.current;
    clearProgress();
    if (storageKey) removeStored(storageKey);
  }, [clearProgress, removeStored]);

  const isGenerating = ["queued", "rendering", "packaging"].includes(progress.phase);

  return { progress, submit, resume, reset, clearProgress, retry, isGenerating };
}
