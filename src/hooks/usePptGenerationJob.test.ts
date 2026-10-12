import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePptGenerationJob } from "./usePptGenerationJob";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_ID = "chapter-1";
const STATUS_URL = `/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_ID}`;
const DOWNLOAD_URL = `/api/ppt/jobs/${JOB_ID}/download?chapterId=${CHAPTER_ID}`;
const NEW_JOB_ID = "33333333-3333-4333-8333-333333333333";
const NEW_STATUS_URL = `/api/ppt/jobs/${NEW_JOB_ID}?chapterId=${CHAPTER_ID}`;
const NEW_DOWNLOAD_URL = `/api/ppt/jobs/${NEW_JOB_ID}/download?chapterId=${CHAPTER_ID}`;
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

function newAdmission() {
  return {
    ...admission("READY"),
    jobId: NEW_JOB_ID,
    statusUrl: NEW_STATUS_URL,
    downloadUrl: NEW_DOWNLOAD_URL,
  };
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
  it("keeps reconnecting through an early 20-second outage and then recovers", async () => {
    vi.useFakeTimers();
    const outageStart = Date.now();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url === "/api/ppt/auto-generate") return jsonResponse(admission("RUNNING"), 202);
      if (Date.now() - outageStart < 20000) throw new TypeError("Failed to fetch");
      return jsonResponse(job("READY"));
    });
    const { result, unmount } = renderHook(() => usePptGenerationJob({ jitterRatio: 0 }));
    let completed = false;
    let rejected = false;
    try {
      act(() => { void result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" })
        .then(() => { completed = true; }, () => { rejected = true; }); });
      await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
      expect(rejected).toBe(false);
      expect(result.current.progress.phase).not.toBe("error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(completed).toBe(true);
      expect(result.current.progress.phase).toBe("done");
    } finally { unmount(); vi.useRealTimers(); }
  });

  it("resets transient failures after a successful running poll", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission(), 202));
    for (let sequence = 0; sequence < 2; sequence++) {
      for (let failure = 0; failure < 5; failure++) fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));
      fetchMock.mockResolvedValueOnce(jsonResponse(job(sequence === 0 ? "RUNNING" : "READY")));
    }
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0], jitterRatio: 0 }));
    await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" }));
    expect(fetchMock).toHaveBeenCalledTimes(13);
    expect(result.current.progress.phase).toBe("done");
  });

  it("shows preparation immediately without changing the legacy Queued phase label", async () => {
    let admit!: (value: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise<Response>((resolve) => { admit = resolve; }));
    const { result } = renderHook(() => usePptGenerationJob());
    let pending!: ReturnType<typeof result.current.submit>;
    act(() => { pending = result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" }); });
    expect(result.current.progress.phaseLabel).toBe("Queued");
    expect(result.current.progress.generation?.headline).toBe("Collecting Your Meeting Data");
    await act(async () => { admit(jsonResponse(admission("READY"), 202)); await pending; });
  });

  it("copies server metadata and records a valid READY duration once including resume", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission("READY"), 202)).mockResolvedValueOnce(jsonResponse(job("READY")));
    const { result } = renderHook(() => usePptGenerationJob());
    await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test", chapterId: CHAPTER_ID }));
    expect(result.current.progress).toMatchObject({ createdAt: CREATED_AT, startedAt: CREATED_AT, completedAt: "2026-08-26T10:01:00Z",
      artifactSize: 2048, expiresAt: "2026-08-27T10:01:00Z", deduplicated: false });
    await act(() => result.current.resume("test"));
    expect(JSON.parse(localStorage.getItem(`ppt-generation-history:v1:${CHAPTER_ID}`)!)).toEqual([{ jobId: JOB_ID, runMs: 60000 }]);
  });

  it.each(["network", 502, 503, 504])("recovers after two %s polling failures and resets the consecutive count", async (failure) => {
    let succeed!: (value: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission(), 202));
    for (let i = 0; i < 2; i++) {
      if (failure === "network") fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      else fetchMock.mockResolvedValueOnce(jsonResponse({}, failure as number));
    }
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { succeed = resolve; }));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0], jitterRatio: 0 }));
    let pending!: ReturnType<typeof result.current.submit>;
    act(() => { pending = result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" }); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(result.current.progress.generation?.headline).toBe("Reconnecting...");
    expect(result.current.progress.error).toBeNull();
    await act(async () => { succeed(jsonResponse(job("READY"))); await pending; });
    expect(result.current.progress.phaseLabel).toBe("Ready");
    expect(result.current.progress.reconnecting).toBe(false);
  });

  it("gives up after the sixth consecutive failed poll while retaining the server pointer", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission(), 202)).mockResolvedValue(jsonResponse({}, 503));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0], jitterRatio: 0 }));
    await act(async () => {
      await expect(result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" })).rejects.toThrow(/temporarily unavailable/);
    });
    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(result.current.progress).toMatchObject({ phase: "error", errorCode: "HTTP_503" });
    expect(localStorage.getItem("test")).not.toBeNull();
  });

  it("retry resubmits the failed input and accepts a new job", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ error: "private" }, 507)).mockResolvedValueOnce(jsonResponse(newAdmission(), 202));
    const { result } = renderHook(() => usePptGenerationJob());
    const input = { url: "/api/ppt/auto-generate", body: { chapterId: CHAPTER_ID, deckType: "WELCOME" }, storageKey: "test" };
    await act(async () => { await expect(result.current.submit(input)).rejects.toThrow(/storage/); });
    await act(() => result.current.retry());
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify(input.body));
    expect(result.current.progress.jobId).toBe(NEW_JOB_ID);
  });

  it("carries error codes and references and turns Retry-After into a deadline", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({}, 429, { "Retry-After": "7" }));
    const { result } = renderHook(() => usePptGenerationJob());
    const before = Date.now();
    await act(async () => { await expect(result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "test" })).rejects.toThrow(/queue/); });
    expect(result.current.progress.errorCode).toBe("HTTP_429");
    expect(result.current.progress.retryAtMs).toBeGreaterThanOrEqual(before + 7000);
  });

  it("submits with 202 and polls without caching but never downloads READY automatically", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockResolvedValueOnce(jsonResponse(job("RUNNING")))
      .mockResolvedValueOnce(jsonResponse(job("RUNNING", { phase: "packaging" })))
      .mockResolvedValueOnce(jsonResponse(job("READY")));
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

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
    expect(click).not.toHaveBeenCalled();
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

  it.each([
    ["cross-origin URL", { downloadUrl: "https://example.test/private.zip" }],
    ["foreign chapter context", { statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter-2` }],
    ["additional query", { downloadUrl: `${DOWNLOAD_URL}&debug=1` }],
  ])("rejects a %s response URL without exposing parser details", async (_case, urls) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ ...admission(), ...urls }, 202),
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

  it("pauses polling while hidden and never downloads automatically when visible again", async () => {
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
    expect(result.current.progress).toMatchObject({ phase: "done", downloadUrl: DOWNLOAD_URL });
    expect(click).not.toHaveBeenCalled();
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

  it.each(["FAILED", "EXPIRED"] as const)(
    "does not let a stale %s poll remove a newer same-key admission",
    async (terminalStatus) => {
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
      let resolveOldPoll!: (response: Response) => void;
      vi.spyOn(globalThis, "fetch")
        .mockImplementationOnce(
          () => new Promise<Response>((resolve) => {
            resolveOldPoll = resolve;
          }),
        )
        .mockResolvedValueOnce(jsonResponse(newAdmission(), 202));
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

      let oldPromise!: Promise<unknown>;
      act(() => {
        oldPromise = result.current.resume("ppt:key");
      });
      const oldOutcome = oldPromise.then(
        () => null,
        (error: unknown) => error,
      );
      await waitFor(() => expect(resolveOldPoll).toBeTypeOf("function"));
      await act(() =>
        result.current.submit({
          url: "/api/ppt/auto-generate",
          body: {},
          storageKey: "ppt:key",
        }),
      );
      resolveOldPoll(jsonResponse(job(terminalStatus)));

      await expect(oldOutcome).resolves.toMatchObject({ name: "AbortError" });
      expect(JSON.parse(localStorage.getItem("ppt:key")!)).toMatchObject({
        jobId: NEW_JOB_ID,
        downloadUrl: NEW_DOWNLOAD_URL,
      });
      expect(result.current.progress).toMatchObject({
        phase: "done",
        jobId: NEW_JOB_ID,
        downloadUrl: NEW_DOWNLOAD_URL,
      });
    },
  );

  it("rejects a READY poll that resolves after reset", async () => {
    let resolvePoll!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockImplementationOnce(
        () => new Promise<Response>((resolve) => {
          resolvePoll = resolve;
        }),
      );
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
    const outcome = pending.then(
      () => null,
      (error: unknown) => error,
    );
    await waitFor(() => expect(resolvePoll).toBeTypeOf("function"));
    act(() => result.current.reset());
    resolvePoll(jsonResponse(job("READY")));

    await expect(outcome).resolves.toMatchObject({ name: "AbortError" });
    expect(result.current.progress.phase).toBe("idle");
    expect(localStorage.getItem("ppt:key")).toBeNull();
    expect(click).not.toHaveBeenCalled();
  });

  it("rejects a stale READY poll after a newer same-key admission", async () => {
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
    let resolveOldPoll!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce(
        () => new Promise<Response>((resolve) => {
          resolveOldPoll = resolve;
        }),
      )
      .mockResolvedValueOnce(jsonResponse(newAdmission(), 202));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    let oldPromise!: Promise<unknown>;
    act(() => {
      oldPromise = result.current.resume("ppt:key");
    });
    const oldOutcome = oldPromise.then(
      () => null,
      (error: unknown) => error,
    );
    await waitFor(() => expect(resolveOldPoll).toBeTypeOf("function"));
    await act(() =>
      result.current.submit({
        url: "/api/ppt/auto-generate",
        body: {},
        storageKey: "ppt:key",
      }),
    );
    resolveOldPoll(jsonResponse(job("READY")));

    await expect(oldOutcome).resolves.toMatchObject({ name: "AbortError" });
    expect(result.current.progress).toMatchObject({
      phase: "done",
      jobId: NEW_JOB_ID,
      downloadUrl: NEW_DOWNLOAD_URL,
    });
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

  it.each([404, 410])(
    "treats HTTP %s during resume as terminal and removes the matching record",
    async (status) => {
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
        jsonResponse({ error: "SECRET server detail" }, status),
      );
      const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

      await act(async () => {
        await expect(result.current.resume("ppt:key")).rejects.toThrow(
          "Please generate it again.",
        );
      });

      expect(localStorage.getItem("ppt:key")).toBeNull();
      expect(result.current.progress.error).toContain("Please generate it again.");
      expect(result.current.progress.error).not.toContain("SECRET");
    },
  );

  it("does not let an HTTP 410 response remove a newer same-key record", async () => {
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
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      localStorage.setItem(
        "ppt:key",
        JSON.stringify({
          jobId: NEW_JOB_ID,
          statusUrl: NEW_STATUS_URL,
          downloadUrl: NEW_DOWNLOAD_URL,
          chapterId: "chapter-1",
          meetingDate: "2026-09-02",
        }),
      );
      return jsonResponse({ error: "expired" }, 410);
    });
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));

    await act(async () => {
      await expect(result.current.resume("ppt:key")).rejects.toThrow(
        "Please generate it again.",
      );
    });

    expect(JSON.parse(localStorage.getItem("ppt:key")!)).toMatchObject({
      jobId: NEW_JOB_ID,
      statusUrl: NEW_STATUS_URL,
    });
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
