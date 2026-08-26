import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePptGenerationJob } from "./usePptGenerationJob";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const STATUS_URL = `/api/ppt/jobs/${JOB_ID}`;
const DOWNLOAD_URL = `${STATUS_URL}/download`;
const CREATED_AT = "2026-08-26T10:00:00Z";

function job(
  status: "QUEUED" | "RUNNING" | "READY" | "FAILED" | "EXPIRED",
  overrides: Record<string, unknown> = {},
) {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-1",
    status,
    phase:
      status === "QUEUED"
        ? "queued"
        : status === "RUNNING"
          ? "rendering"
          : status.toLowerCase(),
    queuePosition: status === "QUEUED" ? 1 : null,
    slidesCount: status === "READY" ? 12 : null,
    slideKeys: status === "READY" ? Array.from({ length: 12 }, (_, i) => `slide-${i}`) : [],
    filename: status === "READY" ? "Kronos-2026-08-26.zip" : null,
    artifactSize: status === "READY" ? 2048 : null,
    etag: status === "READY" ? '"sha256-ready"' : null,
    createdAt: CREATED_AT,
    startedAt: status === "QUEUED" ? null : CREATED_AT,
    completedAt: status === "READY" ? "2026-08-26T10:01:00Z" : null,
    expiresAt: status === "READY" ? "2026-08-27T10:01:00Z" : null,
    error: null,
    statusUrl: STATUS_URL,
    downloadUrl: DOWNLOAD_URL,
    ...overrides,
  };
}

function admission(status: "QUEUED" | "RUNNING" | "READY" = "QUEUED") {
  return { ...job(status), deduplicated: false };
}

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("usePptGenerationJob", () => {
  it("submits with 202, polls without caching, and directly downloads READY once", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockResolvedValueOnce(jsonResponse(job("RUNNING")))
      .mockResolvedValueOnce(jsonResponse(job("RUNNING", { phase: "packaging" })))
      .mockResolvedValueOnce(jsonResponse(job("READY")));
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    let clickedHref = "";
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clickedHref = this.href;
      });

    const { result } = renderHook(() =>
      usePptGenerationJob({ pollDelaysMs: [0, 0, 0], random: () => 0.5 }),
    );

    await act(() =>
      result.current.submit({
        url: "/api/ppt/auto-generate",
        body: { meetingDate: "26 August 2026", chapterId: "chapter-1" },
        storageKey: "ppt:chapter-1:2026-08-26",
        chapterId: "chapter-1",
        meetingDate: "2026-08-26",
      }),
    );

    expect(result.current.progress).toMatchObject({
      phase: "done",
      phaseLabel: "Ready",
      downloadUrl: DOWNLOAD_URL,
      slidesCount: 12,
    });
    expect(click).toHaveBeenCalledOnce();
    expect(clickedHref).toBe(`http://localhost:3000${DOWNLOAD_URL}`);
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [, init] of fetchMock.mock.calls.slice(1)) {
      expect(init).toMatchObject({ cache: "no-store" });
    }
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain(DOWNLOAD_URL);
    expect(JSON.parse(localStorage.getItem("ppt:chapter-1:2026-08-26")!)).toEqual({
      jobId: JOB_ID,
      statusUrl: STATUS_URL,
      downloadUrl: DOWNLOAD_URL,
      chapterId: "chapter-1",
      meetingDate: "2026-08-26",
    });
  });

  it("requires exactly 202 admission and provides an actionable 429 retry message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ error: "private queue detail" }, 429, { "Retry-After": "7" }),
    );
    const { result } = renderHook(() => usePptGenerationJob());

    await act(async () => {
      await expect(
        result.current.submit({
          url: "/api/ppt/auto-generate",
          body: {},
          storageKey: "ppt:key",
        }),
      ).rejects.toThrow("PPT generation queue is full. Try again in 7 seconds.");
    });

    expect(result.current.progress.error).toBe(
      "PPT generation queue is full. Try again in 7 seconds.",
    );
    expect(result.current.progress.error).not.toContain("private");
    expect(localStorage.getItem("ppt:key")).toBeNull();

    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(admission(), 200));
    await act(async () => {
      await expect(
        result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }),
      ).rejects.toThrow("unexpected response");
    });
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });

  it("rejects malformed or cross-origin response URLs without exposing parser details", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ ...admission(), downloadUrl: "https://example.test/private.zip" }, 202),
    );
    const { result } = renderHook(() => usePptGenerationJob());

    await act(async () => {
      await expect(
        result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }),
      ).rejects.toThrow("invalid response");
    });

    expect(result.current.progress.error).toBe(
      "PPT service returned an invalid response. Please try again.",
    );
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });

  it("pauses polling while the document is hidden", async () => {
    let visibility: DocumentVisibilityState = "hidden";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockResolvedValueOnce(jsonResponse(job("READY")));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.submit({
        url: "/api/ppt/auto-generate",
        body: {},
        storageKey: "ppt:key",
      });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await act(() => pending);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(click).toHaveBeenCalledOnce();
  });

  it("aborts an in-flight poll on unmount without requesting the artifact", async () => {
    let pollSignal: AbortSignal | undefined;
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(jsonResponse(admission(), 202));
    fetchMock.mockImplementationOnce((_url, init) => {
      pollSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        pollSignal?.addEventListener("abort", () => reject(pollSignal?.reason), { once: true });
      });
    });
    const { result, unmount } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current
        .submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" })
        .catch(() => undefined);
    });
    await waitFor(() => expect(pollSignal).toBeDefined());
    unmount();
    await pending;

    expect(pollSignal?.aborted).toBe(true);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain(DOWNLOAD_URL);
  });

  it("does not let a late admission repopulate storage after reset", async () => {
    let resolveAdmission!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () => new Promise<Response>((resolve) => {
        resolveAdmission = resolve;
      }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(() => usePptGenerationJob());

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.submit({
        url: "/api/ppt/auto-generate",
        body: {},
        storageKey: "ppt:key",
      });
    });
    await waitFor(() => expect(resolveAdmission).toBeTypeOf("function"));
    act(() => result.current.reset());
    resolveAdmission(jsonResponse(admission("READY"), 202));

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(localStorage.getItem("ppt:key")).toBeNull();
    expect(result.current.progress.phase).toBe("idle");
    expect(click).not.toHaveBeenCalled();
  });

  it("resumes READY as a retained link but never auto-clicks it", async () => {
    localStorage.setItem(
      "ppt:key",
      JSON.stringify({
        jobId: JOB_ID,
        statusUrl: STATUS_URL,
        downloadUrl: DOWNLOAD_URL,
        chapterId: "chapter-1",
        meetingDate: "2026-08-26",
      }),
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(job("READY")));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    await act(() => result.current.resume("ppt:key"));

    expect(result.current.progress).toMatchObject({
      phase: "done",
      phaseLabel: "Ready",
      downloadUrl: DOWNLOAD_URL,
    });
    expect(click).not.toHaveBeenCalled();
    expect(localStorage.getItem("ppt:key")).not.toBeNull();
  });

  it("removes failed and reset records and sanitizes terminal errors", async () => {
    localStorage.setItem(
      "ppt:key",
      JSON.stringify({
        jobId: JOB_ID,
        statusUrl: STATUS_URL,
        downloadUrl: DOWNLOAD_URL,
        chapterId: "chapter-1",
        meetingDate: "2026-08-26",
      }),
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        job("FAILED", {
          phase: "failed",
          error: {
            code: "RENDER_FAILED",
            message: "<script>Deck\u0000 generation failed</script>",
            diagnosticId: "22222222-2222-4222-8222-222222222222",
          },
        }),
      ),
    );
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    await act(async () => {
      await expect(result.current.resume("ppt:key")).rejects.toThrow("Deck generation failed");
    });
    expect(result.current.progress.error).toBe("Deck generation failed");
    expect(localStorage.getItem("ppt:key")).toBeNull();

    localStorage.setItem("ppt:key", "stale");
    act(() => result.current.reset());
    expect(result.current.progress.phase).toBe("idle");
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });
});
