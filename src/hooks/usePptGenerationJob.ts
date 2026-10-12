"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { describeGeneration, readRunHistory, recordRun, type GenerationDescription } from "@/lib/ppt/generation-progress";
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
  chapterId?: string;
  createdAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
  queuePosition?: number | null;
  artifactSize?: number | null;
  errorCode?: string;
  diagnosticId?: string;
  deduplicated?: boolean;
  submittedAtMs?: number;
  packagingAtMs?: number;
  reconnecting?: boolean;
  retryAtMs?: number;
  generation?: GenerationDescription;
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
  constructor(message: string, readonly code?: string, readonly diagnosticId?: string, readonly retryAtMs?: number) {
    super(message);
  }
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

function sanitizeMessage(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return cleaned || fallback;
}

function retryAfterMessage(response: Response): string {
  const retryAfter = response.headers.get("Retry-After")?.trim();
  if (retryAfter && /^\d+$/.test(retryAfter)) {
    const seconds = Number(retryAfter);
    return `PPT generation queue is full. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }
  return "PPT generation queue is full. Please try again shortly.";
}

function responseError(response: Response): PublicPptError {
  const code = `HTTP_${response.status}`;
  if (response.status === 429) {
    const value = response.headers.get("Retry-After")?.trim();
    const delay = value && /^\d+$/.test(value) ? Number(value) * 1000 : value ? Date.parse(value) - Date.now() : 0;
    return new PublicPptError(retryAfterMessage(response), code, undefined, Number.isFinite(delay) ? Date.now() + Math.max(0, delay) : undefined);
  }
  if (response.status === 400) return new PublicPptError("PPT generation request was rejected.", code);
  if (response.status === 401) return new PublicPptError("Your session has expired. Please sign in again.", code);
  if (response.status === 403) return new PublicPptError("You do not have access to this PPT job.", code);
  if (response.status === 404) {
    return new PublicPptError(
      "This PPT generation job is no longer available. Please generate it again.",
      code,
    );
  }
  if (response.status === 410) {
    return new PublicPptError(
      "This PPT generation job has expired. Please generate it again.",
      code,
    );
  }
  if (response.status === 507) return new PublicPptError("PPT job storage is unavailable. Please try again later.", code);
  if ([502, 503, 504].includes(response.status)) {
    return new PublicPptError("PPT service is temporarily unavailable. Please try again.", code);
  }
  return new PublicPptError(`PPT service returned an unexpected response (HTTP ${response.status}).`, code);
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
    chapterId: job.chapterId,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    expiresAt: job.expiresAt,
    queuePosition: job.queuePosition,
    artifactSize: job.artifactSize,
    errorCode: job.error?.code ?? (job.status === "EXPIRED" ? "EXPIRED" : undefined),
    diagnosticId: job.error?.diagnosticId,
    deduplicated: "deduplicated" in job ? Boolean(job.deduplicated) : undefined,
    reconnecting: false,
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

  const describeProgress = useCallback((next: GenerateProgress, previousPercent = 0): GenerateProgress => ({
    ...next,
    generation: describeGeneration(next, Date.now(), next.chapterId ? readRunHistory(next.chapterId) : [], previousPercent),
  }), []);

  const updateFromJob = useCallback((job: PublicPptJob) => {
    setProgress((previous) => {
      const sameJob = previous.jobId === job.jobId || previous.jobId === null;
      const next = { ...progressFromJob(job), submittedAtMs: previous.submittedAtMs,
        deduplicated: "deduplicated" in job ? Boolean(job.deduplicated) : previous.deduplicated,
        packagingAtMs: /packag|bundl|archiv|zip/i.test(job.phase) ? previous.packagingAtMs ?? Date.now() : previous.packagingAtMs };
      return describeProgress(next, sameJob ? previous.generation?.percent ?? 0 : 0);
    });
  }, [describeProgress]);

  const ticking = ["queued", "rendering", "packaging"].includes(progress.phase) ||
    (progress.phase === "error" && (progress.generation?.retrySeconds ?? 0) > 0);
  useEffect(() => {
    if (!ticking) return;
    const refresh = () => setProgress((previous) => describeProgress(previous, previous.generation?.percent ?? 0));
    const timer = window.setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [describeProgress, ticking]);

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

  const setError = useCallback((message: string, operation: number, error?: PublicPptError) => {
    if (!isCurrent(operation)) return;
    setProgress((previous) => describeProgress({
      ...previous,
      phase: "error",
      phaseLabel: "Error",
      error: message,
      errorCode: error?.code ?? previous.errorCode,
      diagnosticId: error?.diagnosticId ?? previous.diagnosticId,
      retryAtMs: error?.retryAtMs,
      reconnecting: false,
    }));
  }, [describeProgress, isCurrent]);

  const pollUntilTerminal = useCallback(async (
    stored: StoredPptJob,
    storageKey: string,
    signal: AbortSignal,
    operation: number,
  ): Promise<PublicPptJob> => {
    let consecutiveFailures = 0;
    for (let attempt = 0; ; attempt += 1) {
      await waitUntilVisible(signal);
      let response: Response;
      try {
        response = await fetch(stored.statusUrl, { cache: "no-store", signal });
        requireCurrent(operation, signal);
        if ([502, 503, 504].includes(response.status)) throw responseError(response);
      } catch (error) {
        requireCurrent(operation, signal);
        if (isAbort(error)) throw error;
        if (++consecutiveFailures > 5) throw error;
        setProgress((previous) => describeProgress({ ...previous, reconnecting: true }, previous.generation?.percent ?? 0));
        // Failed polls need a longer backoff than admission's eager polls.
        // With defaults the five waits span 23 s, allowing the approved 20 s
        // offline check to recover even immediately after admission.
        const index = Math.min(Math.max(attempt, consecutiveFailures + 2), Math.max(0, pollDelaysMs.length - 1));
        const base = pollDelaysMs[index] ?? POLL_DELAYS_MS[POLL_DELAYS_MS.length - 1];
        await abortableDelay(jitteredDelay(base, jitterRatio, random), signal);
        continue;
      }
      requireCurrent(operation, signal);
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
        if (error instanceof InvalidPptResponseError) throw error;
        invalidResponse();
      }
      requireCurrent(operation, signal);
      if (
        job.jobId !== stored.jobId ||
        job.chapterId !== stored.chapterId ||
        job.statusUrl !== stored.statusUrl ||
        job.downloadUrl !== stored.downloadUrl
      ) {
        invalidResponse();
      }
      consecutiveFailures = 0;
      updateFromJob(job);
      if (["READY", "FAILED", "EXPIRED"].includes(job.status)) {
        requireCurrent(operation, signal);
        return job;
      }
      const index = Math.min(attempt, Math.max(0, pollDelaysMs.length - 1));
      const base = pollDelaysMs[index] ?? POLL_DELAYS_MS[POLL_DELAYS_MS.length - 1];
      await abortableDelay(jitteredDelay(base, jitterRatio, random), signal);
    }
  }, [describeProgress, jitterRatio, pollDelaysMs, random, removeStoredIfMatching, requireCurrent, updateFromJob]);

  const finishTerminal = useCallback((
    job: PublicPptJob,
    storageKey: string,
    operation: number,
    signal: AbortSignal,
  ): ReadyPptJob => {
    requireCurrent(operation, signal);
    if (isReady(job)) {
      if (job.startedAt && job.completedAt) recordRun(job.chapterId, job.jobId, Date.parse(job.completedAt) - Date.parse(job.startedAt));
      updateFromJob(job);
      return job;
    }
    removeStoredIfMatching(storageKey, job.jobId);
    const fallback = job.status === "EXPIRED"
      ? "This PPT generation job has expired. Please generate it again."
      : "PPT generation failed. Please try again.";
    throw new PublicPptError(sanitizeMessage(job.error?.message, fallback), job.status === "EXPIRED" ? "EXPIRED" : job.error?.code, job.error?.diagnosticId);
  }, [removeStoredIfMatching, requireCurrent, updateFromJob]);

  const handleError = useCallback((error: unknown, operation: number, signal: AbortSignal) => {
    requireCurrent(operation, signal);
    if (isAbort(error)) throw error;
    const message = error instanceof PublicPptError
      ? error.message
      : error instanceof InvalidPptResponseError || error instanceof TypeError
        ? "PPT service returned an invalid response. Please try again."
        : "Unable to reach the PPT service. Please try again.";
    setError(message, operation, error instanceof PublicPptError ? error : undefined);
    throw error instanceof PublicPptError ? error : new PublicPptError(message);
  }, [requireCurrent, setError]);

  const submit = useCallback(async (input: SubmitPptGenerationJob): Promise<ReadyPptJob> => {
    lastInputRef.current = input;
    const { controller, operation } = beginOperation(input.storageKey);
    if (isCurrent(operation)) {
      setProgress(describeProgress({ ...INITIAL_PROGRESS, phase: "queued", phaseLabel: "Queued", submittedAtMs: Date.now(), chapterId: input.chapterId }));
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
      try {
        localStorage.setItem(input.storageKey, JSON.stringify(stored));
      } catch {
        // Continue the admitted server job if storage is unavailable.
      }
      if (isCurrent(operation)) updateFromJob(admission);
      const terminal = ["READY", "FAILED", "EXPIRED"].includes(admission.status)
        ? admission
        : await pollUntilTerminal(stored, input.storageKey, controller.signal, operation);
      requireCurrent(operation, controller.signal);
      return finishTerminal(terminal, input.storageKey, operation, controller.signal);
    } catch (error) {
      return handleError(error, operation, controller.signal);
    }
  }, [beginOperation, describeProgress, finishTerminal, handleError, isCurrent, pollUntilTerminal, requireCurrent, updateFromJob]);

  const retry = useCallback((): Promise<ReadyPptJob> => {
    if (!lastInputRef.current) return Promise.reject(new PublicPptError("Pick your settings and generate the deck again."));
    return submit(lastInputRef.current);
  }, [submit]);

  const resume = useCallback(async (storageKey: string): Promise<ReadyPptJob | null> => {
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
      if (isCurrent(operation)) {
        setProgress({ ...INITIAL_PROGRESS, phase: "queued", phaseLabel: "Queued", jobId: stored.jobId, statusUrl: stored.statusUrl });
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

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    operationRef.current += 1;
    if (storageKeyRef.current) removeStored(storageKeyRef.current);
    storageKeyRef.current = null;
    lastInputRef.current = null;
    if (mountedRef.current) setProgress(INITIAL_PROGRESS);
  }, [removeStored]);

  const isGenerating = ["queued", "rendering", "packaging"].includes(progress.phase);

  return { progress, submit, resume, reset, retry, isGenerating };
}
