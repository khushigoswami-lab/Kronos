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

  it("removes failed and reset records without exposing terminal diagnostic text", async () => {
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
      await expect(result.current.resume("ppt:key")).rejects.toThrow("Presentation generation failed.");
    });
    expect(result.current.progress.error).toBe("Presentation generation failed. Please try again.");
    expect(localStorage.getItem("ppt:key")).toBeNull();

    localStorage.setItem("ppt:key", "stale");
    act(() => result.current.reset());
    expect(result.current.progress.phase).toBe("idle");
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });

  it("uses a safe fallback for an unknown terminal error code instead of backend text", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({
      ...job("FAILED"), deduplicated: false,
      error: { code: "UNKNOWN_INTERNAL_ERROR", message: "private backend detail /srv/render secret=test-only", diagnosticId: "22222222-2222-4222-8222-222222222222" },
    }, 202));
    const { result } = renderHook(() => usePptGenerationJob());
    await act(async () => {
      await expect(result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }))
        .rejects.toThrow("PPT generation failed. Please try again.");
    });
    expect(result.current.progress.error).toBe("PPT generation failed. Please try again.");
  });
  describe("a network blip while polling", () => {
    const submitInput = { url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" };

    it("keeps polling through a failed status fetch instead of showing an error", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(jsonResponse(admission(), 202))
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce(jsonResponse(job("RUNNING")))
        .mockResolvedValueOnce(jsonResponse(job("READY")));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      await act(async () => {
        await expect(result.current.submit(submitInput)).resolves.toMatchObject({ status: "READY" });
      });

      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(result.current.progress).toMatchObject({ phase: "done", error: null, downloadUrl: DOWNLOAD_URL });
    });

    it.each([502, 503, 504])("keeps polling through a temporary HTTP %i", async (status) => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(jsonResponse(admission(), 202))
        .mockResolvedValueOnce(jsonResponse({ error: "private upstream detail" }, status))
        .mockResolvedValueOnce(jsonResponse(job("READY")));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      await act(async () => {
        await expect(result.current.submit(submitInput)).resolves.toMatchObject({ status: "READY" });
      });

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(result.current.progress.error).toBeNull();
    });

    it("stays in the working phase and says it is reconnecting while the blip lasts", async () => {
      let releaseSecondPoll!: (response: Response) => void;
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(jsonResponse(admission("RUNNING"), 202))
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockImplementationOnce(() => new Promise<Response>((resolve) => { releaseSecondPoll = resolve; }));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      let pending!: Promise<unknown>;
      act(() => { pending = result.current.submit(submitInput); });
      await waitFor(() => expect(result.current.progress.phaseLabel).toBe("Reconnecting"));
      expect(result.current.isGenerating).toBe(true);
      expect(result.current.progress.error).toBeNull();

      await act(async () => {
        releaseSecondPoll(jsonResponse(job("READY")));
        await pending;
      });
      expect(result.current.progress).toMatchObject({ phase: "done", phaseLabel: "Ready", error: null });
    });

    it("still reports a real failure once the service stays unreachable", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(jsonResponse(admission(), 202))
        .mockRejectedValue(new TypeError("Failed to fetch private backend detail"));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      await act(async () => {
        await expect(result.current.submit(submitInput)).rejects.toThrow("Unable to reach the PPT service");
      });

      expect(fetchMock.mock.calls.length).toBeGreaterThan(3);
      expect(result.current.progress.phase).toBe("error");
      expect(result.current.progress.error).toBe("Unable to reach the PPT service. Please try again.");
      expect(result.current.progress.error).not.toContain("private");
    });

    it("a successful poll resets the failure budget", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission(), 202));
      for (let round = 0; round < 3; round += 1) {
        for (let blip = 0; blip < 8; blip += 1) fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        fetchMock.mockResolvedValueOnce(jsonResponse(job("RUNNING")));
      }
      fetchMock.mockResolvedValueOnce(jsonResponse(job("READY")));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      await act(async () => {
        await expect(result.current.submit(submitInput)).resolves.toMatchObject({ status: "READY" });
      });
      expect(result.current.progress.error).toBeNull();
    });

    it.each([401, 403, 404, 410])("does not retry a real HTTP %i", async (status) => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(jsonResponse(admission(), 202))
        .mockResolvedValue(jsonResponse({}, status));
      const { result } = renderHook(() =>
        usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }),
      );

      await act(async () => {
        await expect(result.current.submit(submitInput)).rejects.toThrow();
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result.current.progress.phase).toBe("error");
    });
  });
});
