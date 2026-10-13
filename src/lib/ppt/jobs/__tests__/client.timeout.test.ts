import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PPT_JOB_REQUEST_TIMEOUT_MS,
  PptJobTimeoutError,
  fetchPptJobDownload,
  getPptJob,
  submitPptJob,
} from "../client";
import type { PptJobRequest } from "../types";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function validRequest(): PptJobRequest {
  return {
    fingerprint: "a".repeat(64),
    chapterId: "chapter-1",
    downloadFilename: "weekly-meeting.zip",
    payload: { slides: {}, enabled: {} },
    attachments: [],
    contractVersion: 1,
  };
}

/** A fetch that never answers until its AbortSignal fires, like a hung ppt-service. */
function hangingFetch() {
  return vi.fn(
    (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return; // no timeout wired: hangs forever, the test would time out
        const fail = () => reject(signal.reason);
        if (signal.aborted) fail();
        else signal.addEventListener("abort", fail, { once: true });
      }),
  );
}

describe("ppt-service submit and status timeouts", () => {
  beforeEach(() => {
    vi.stubEnv("PPT_SERVICE_URL", "http://ppt-service:5051");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("bounds submit and status calls at 60 seconds", () => {
    expect(PPT_JOB_REQUEST_TIMEOUT_MS).toBe(60_000);
  });

  it("gives submit and status a fresh AbortSignal.timeout(60_000) each, and the download proxy none", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchSpy);

    await submitPptJob(validRequest()).catch(() => undefined);
    await getPptJob(JOB_ID).catch(() => undefined);
    expect(timeout).toHaveBeenCalledTimes(2);
    expect(timeout).toHaveBeenNthCalledWith(1, 60_000);
    expect(timeout).toHaveBeenNthCalledWith(2, 60_000);
    const [submitInit, statusInit] = fetchSpy.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[1],
    );
    expect(submitInit.signal).toBeInstanceOf(AbortSignal);
    expect(statusInit.signal).toBeInstanceOf(AbortSignal);
    expect(submitInit.signal).not.toBe(statusInit.signal);

    timeout.mockClear();
    fetchSpy.mockClear();
    await fetchPptJobDownload(JOB_ID, { Range: "bytes=0-9" });
    expect(timeout).not.toHaveBeenCalled();
    const downloadInit = (fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(downloadInit.signal).toBeUndefined();
  });

  it("turns a hung submit into PptJobTimeoutError once the signal fires", async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.stubGlobal("fetch", hangingFetch());

    const pending = submitPptJob(validRequest());
    controller.abort(new DOMException("The operation timed out.", "TimeoutError"));

    await expect(pending).rejects.toBeInstanceOf(PptJobTimeoutError);
    await expect(pending).rejects.toThrow("PPT service did not respond in time");
  });

  it("turns a hung status call into PptJobTimeoutError once the signal fires", async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.stubGlobal("fetch", hangingFetch());

    const pending = getPptJob(JOB_ID);
    controller.abort(new DOMException("The operation timed out.", "TimeoutError"));

    await expect(pending).rejects.toBeInstanceOf(PptJobTimeoutError);
  });

  it("does not reclassify other fetch failures as timeouts", async () => {
    const failure = new TypeError("fetch failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));

    await expect(submitPptJob(validRequest())).rejects.toBe(failure);
    await expect(getPptJob(JOB_ID)).rejects.toBe(failure);
  });

  it("does not wrap a caller abort as a timeout", async () => {
    const failure = new DOMException("aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));

    await expect(submitPptJob(validRequest())).rejects.toBe(failure);
  });
});
