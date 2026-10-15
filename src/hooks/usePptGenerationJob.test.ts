import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePptGenerationJob } from "./usePptGenerationJob";
import { describeGeneration } from "@/lib/ppt/generation-progress";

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
  it.each(["network", 502, 503, 504, 522, 523, 524])("shows reconnecting during initial resume blip %s and recovers", async (failure) => {
    localStorage.setItem("ppt:key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    let release!: (response: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch");
    if (failure === "network") fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    else fetchMock.mockResolvedValueOnce(jsonResponse({}, failure as number));
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve; }));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));
    let pending!: ReturnType<typeof result.current.resume>;
    act(() => { pending = result.current.resume("ppt:key"); });
    await waitFor(() => expect(release).toBeTypeOf("function"));
    expect(describeGeneration(result.current.progress, 0).headline).toBe("Reconnecting...");
    expect(result.current.progress.error).toBeNull();
    await act(async () => { release(jsonResponse(job("READY"))); await pending; });
    expect(result.current.progress.phase).toBe("done");
    expect(result.current.progress.isResuming).toBeFalsy();
  });

  it("clears the resume placeholder and stale expiry code on an uncoded terminal poll error", async () => {
    localStorage.setItem("ppt:key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    let release!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(job("RUNNING", { error: { code: "EXPIRED", message: "old", diagnosticId: JOB_ID } })))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve; }));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));
    let pending!: ReturnType<typeof result.current.resume>;
    act(() => { pending = result.current.resume("ppt:key"); });
    await waitFor(() => expect(release).toBeTypeOf("function"));
    expect(result.current.progress.errorCode).toBe("EXPIRED");
    await act(async () => { release(jsonResponse({}, 401)); await expect(pending).rejects.toThrow(); });
    expect(result.current.progress.errorCode).toBeUndefined();
    expect(result.current.progress.isResuming).toBeFalsy();
    expect(describeGeneration(result.current.progress, 0).headline).toBe("We Couldn't Finish Your Deck");
  });

  it("clears isResuming on a terminal initial status error", async () => {
    localStorage.setItem("ppt:key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({}, 401));
    const { result } = renderHook(() => usePptGenerationJob());
    await act(async () => { await expect(result.current.resume("ppt:key")).rejects.toThrow(); });
    expect(result.current.progress.isResuming).toBeFalsy();
  });
  it("checks a resumed pointer without claiming queue state or a new start time before server metadata", async () => {
    localStorage.setItem("resume-key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    let resolveStatus!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((resolve) => { resolveStatus = resolve; }));
    const { result } = renderHook(() => usePptGenerationJob());
    let pending!: ReturnType<typeof result.current.resume>;
    act(() => { pending = result.current.resume("resume-key", { chapterId: CHAPTER_ID, meetingDate: "2026-08-26" }); });
    expect(result.current.progress).toMatchObject({ phase: "rendering", phaseLabel: "Checking", isResuming: true, jobId: JOB_ID });
    expect(result.current.progress.submittedAtMs).toBeUndefined();
    expect(result.current.progress.startedAt).toBeUndefined();
    await waitFor(() => expect(resolveStatus).toBeTypeOf("function"));
    await act(async () => { resolveStatus(jsonResponse(job("READY"))); await pending; });
    expect(result.current.progress).toMatchObject({ phase: "done", createdAt: CREATED_AT, startedAt: CREATED_AT, completedAt: "2026-08-26T10:01:00Z" });
    expect(result.current.progress.isResuming).toBeUndefined();
  });

  it.each([{ chapterId: "chapter-2", meetingDate: "2026-08-26" }, { chapterId: CHAPTER_ID, meetingDate: "2026-09-02" }])("rejects mismatched stored scope before polling: %o", async (scope) => {
    localStorage.setItem("resume-key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { result } = renderHook(() => usePptGenerationJob());
    await act(async () => { await expect(result.current.resume("resume-key", scope)).rejects.toThrow("invalid response"); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("resume-key")).toBeNull();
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

    it.each([502, 503, 504, 522, 523, 524])("keeps polling through a temporary HTTP %i", async (status) => {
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

  it("copies real server timing and queue metadata while retaining baseline phase labels", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission("READY"), 202));
    const { result } = renderHook(() => usePptGenerationJob());
    await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }));
    expect(result.current.progress).toMatchObject({ phase: "done", phaseLabel: "Ready", createdAt: CREATED_AT, startedAt: CREATED_AT, completedAt: "2026-08-26T10:01:00Z", artifactSize: 2048 });
  });

  it("coalesces duplicate submits and retries the last input after failure", async () => {
    let release!: (response: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { release = resolve; }))
      .mockResolvedValueOnce(jsonResponse(admission("READY"), 202));
    const { result } = renderHook(() => usePptGenerationJob());
    const input = { url: "/api/ppt/auto-generate", body: { chapterId: CHAPTER_ID }, storageKey: "ppt:key" };
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.submit(input).catch((error: Error) => error.message);
      second = result.current.submit(input).catch((error: Error) => error.message);
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(async () => { release(jsonResponse({}, 503)); await Promise.all([first, second]); });
    expect(result.current.progress.phase).toBe("error");
    await act(() => result.current.retry());
    expect(result.current.progress.phase).toBe("done");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify(input.body));
  });

  it("tolerates a dropped status response body and retains expiry metadata", async () => {
    const dropped = jsonResponse({});
    vi.spyOn(dropped, "json").mockRejectedValue(new TypeError("body connection dropped"));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockResolvedValueOnce(dropped)
      .mockResolvedValueOnce(jsonResponse(job("READY")));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));
    await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }));
    expect(result.current.progress).toMatchObject({ phase: "done", error: null, expiresAt: "2026-08-27T10:01:00Z" });
  });

  it("rejects a stored cross-chapter pointer before polling it", async () => {
    localStorage.setItem("ppt:key", JSON.stringify({ jobId: JOB_ID, chapterId: CHAPTER_ID, meetingDate: "2026-08-26", statusUrl: STATUS_URL, downloadUrl: DOWNLOAD_URL }));
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { result } = renderHook(() => usePptGenerationJob());
    await act(async () => {
      await expect(result.current.resume("ppt:key", { chapterId: "other", meetingDate: "2026-08-26" })).rejects.toThrow("invalid response");
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });

  it("exposes expiration for the loader and lets retry without an input do nothing", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(admission(), 202))
      .mockResolvedValueOnce(jsonResponse({}, 410));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));
    await act(async () => { await expect(result.current.retry()).resolves.toBeNull(); });
    await act(async () => {
      await expect(result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" })).rejects.toThrow("expired");
    });
    expect(result.current.progress).toMatchObject({ phase: "error", errorCode: "EXPIRED" });
  });

  it("continues the server job but exposes unavailable resume storage", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Storage disabled", "SecurityError"); });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(admission("RUNNING"), 202)).mockResolvedValueOnce(jsonResponse(job("READY")));
    const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0] }));
    await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:key" }));
    expect(result.current.progress).toMatchObject({ phase: "done", canResume: false, error: null });
    expect(localStorage.getItem("ppt:key")).toBeNull();
  });
});
