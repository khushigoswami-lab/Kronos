import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode, useCallback, useState } from "react";
import { usePptGenerationJob } from "./usePptGenerationJob";

import {
  clearPptBuilderJobPointer,
  createPptBuilderJobPointer,
  persistPptBuilderJobPointer,
  usePptBuilderJobResume,
} from "./usePptBuilderJobResume";

const CHAPTER_ID = "chapter-1";
const MEETING_DATE = "2026-08-28";

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function resumeOptions(resume: (key: string) => Promise<unknown>, mode: "auto" | "manual" = "auto") {
  return { selectedChapterId: CHAPTER_ID, meetingDate: MEETING_DATE, mode,
    resume, clearProgress: vi.fn(), setMode: vi.fn(), setMeetingDate: vi.fn() };
}

// Match the page: restoration must commit real setter updates before the
// asynchronous resume settles. Mock setters cannot exercise that lifecycle.
function useStatefulResume(options: Pick<Parameters<typeof usePptBuilderJobResume>[0], "resume" | "clearProgress">) {
  const [selectedChapterId, setChapter] = useState<string | null>(CHAPTER_ID);
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  usePptBuilderJobResume({ ...options, selectedChapterId, mode, meetingDate, setMode, setMeetingDate });
  return { selectedChapterId, mode, meetingDate, setChapter, setMode, setMeetingDate };
}

function Harness({
  resume,
  setMode,
  setMeetingDate,
}: {
  resume: (storageKey: string) => Promise<unknown>;
  setMode: (mode: "auto" | "manual") => void;
  setMeetingDate: (date: string) => void;
}) {
  usePptBuilderJobResume({
    selectedChapterId: CHAPTER_ID,
    meetingDate: MEETING_DATE,
    mode: "auto",
    clearProgress: vi.fn(),
    resume,
    setMode,
    setMeetingDate,
  });
  return null;
}

describe("PPT builder persisted current-job pointer", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  describe.each([false, true])("stateful restoration (StrictMode=%s)", (strict) => {
    it.each(["mode", "date", "both"])("cleans after deferred null with restored %s", async (difference) => {
      const today = new Date().toISOString().slice(0, 10);
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, difference === "mode" ? today : MEETING_DATE,
        difference === "date" ? "auto" : "manual");
      persistPptBuilderJobPointer(pointer);
      const pending = deferred();
      const resume = vi.fn<(key: string) => Promise<unknown>>(() => pending.promise);
      const clearProgress = vi.fn();
      const { result } = renderHook(() => useStatefulResume({ resume, clearProgress }),
        { wrapper: strict ? StrictMode : undefined });
      expect(result.current).toMatchObject({ mode: pointer.mode, meetingDate: pointer.meetingDate });
      expect(resume.mock.calls.every(([key]) => key === pointer.storageKey)).toBe(true);
      await act(async () => { pending.resolve(null); });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
    });

    it.each(["mode", "date", "both"])("cleans after deferred rejection with restored %s", async (difference) => {
      const today = new Date().toISOString().slice(0, 10);
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, difference === "mode" ? today : MEETING_DATE,
        difference === "date" ? "auto" : "manual");
      persistPptBuilderJobPointer(pointer);
      const pending = deferred();
      const resume = vi.fn<(key: string) => Promise<unknown>>(() => pending.promise);
      const clearProgress = vi.fn();
      const { result } = renderHook(() => useStatefulResume({ resume, clearProgress }),
        { wrapper: strict ? StrictMode : undefined });
      expect(result.current).toMatchObject({ mode: pointer.mode, meetingDate: pointer.meetingDate });
      expect(resume.mock.calls.every(([key]) => key === pointer.storageKey)).toBe(true);
      await act(async () => { pending.reject(new Error("Job expired")); });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
    });
  });

  it.each(["null", "reject"])("cleans a restored chapter after deferred %s", async (completion) => {
    const pointer = createPptBuilderJobPointer("chapter-2", MEETING_DATE, "manual");
    persistPptBuilderJobPointer(pointer);
    const pending = deferred();
    const resume = vi.fn().mockResolvedValueOnce({ status: "READY" }).mockImplementation(() => pending.promise);
    const clearProgress = vi.fn();
    const { result } = renderHook(() => useStatefulResume({ resume, clearProgress }));
    act(() => result.current.setChapter("chapter-2"));
    expect(result.current).toMatchObject({ mode: "manual", meetingDate: MEETING_DATE });
    expect(resume).toHaveBeenCalledTimes(2);
    expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: "chapter-2", meetingDate: MEETING_DATE });
    await act(async () => {
      if (completion === "null") pending.resolve(null);
      else pending.reject(new Error("Job missing"));
    });
    expect(localStorage.getItem("ppt-builder-current-job:chapter-2")).toBeNull();
  });

  it.each(["null", "reject"])("StrictMode invalidates the first operation but cleans the replay on %s", async (completion) => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
    const raw = persistPptBuilderJobPointer(pointer);
    const first = deferred();
    const replay = deferred();
    const resume = vi.fn().mockImplementationOnce(() => first.promise).mockImplementation(() => replay.promise);
    const clearProgress = vi.fn();
    const { result } = renderHook(() => useStatefulResume({ resume, clearProgress }), { wrapper: StrictMode });
    expect(result.current).toMatchObject({ mode: "manual", meetingDate: MEETING_DATE });
    expect(resume).toHaveBeenCalledTimes(2);
    expect(resume).toHaveBeenNthCalledWith(1, pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
    expect(resume).toHaveBeenNthCalledWith(2, pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
    await act(async () => {
      if (completion === "null") first.resolve(null);
      else first.reject(new Error("Obsolete"));
    });
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(raw);
    await act(async () => {
      if (completion === "null") replay.resolve(null);
      else replay.reject(new Error("Expired"));
    });
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
  });

  describe.each(["null", "reject"])("stateful restored %s completion", (completion) => {
    it.each(["mode", "date", "chapter", "no chapter", "invalid date", "unmount"])("stays canceled after %s round-trip", async (selection) => {
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
      const raw = persistPptBuilderJobPointer(pointer);
      const pending = deferred();
      const resume = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue({ status: "READY" });
      const clearProgress = vi.fn();
      const { result, unmount } = renderHook(() => useStatefulResume({ resume, clearProgress }));
      expect(result.current).toMatchObject({ mode: "manual", meetingDate: MEETING_DATE });
      if (selection === "unmount") unmount();
      else {
        act(() => {
          if (selection === "mode") result.current.setMode("auto");
          else if (selection === "date") result.current.setMeetingDate("2026-09-04");
          else if (selection === "invalid date") result.current.setMeetingDate("");
          else result.current.setChapter(selection === "no chapter" ? null : "chapter-2");
        });
        act(() => {
          result.current.setChapter(CHAPTER_ID);
          result.current.setMode("manual");
          result.current.setMeetingDate(MEETING_DATE);
        });
        expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
      }
      await act(async () => {
        if (completion === "null") pending.resolve(null);
        else pending.reject(new DOMException("Aborted", "AbortError"));
      });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(raw);
    });

    it.each(["new intent", "admitted", "no initial pointer"])("preserves %s after state synchronization", async (guard) => {
      const today = new Date().toISOString().slice(0, 10);
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, guard === "no initial pointer" ? today : MEETING_DATE,
        guard === "no initial pointer" ? "auto" : "manual");
      if (guard !== "no initial pointer") persistPptBuilderJobPointer(pointer);
      const pending = deferred();
      const clearProgress = vi.fn();
      renderHook(() => useStatefulResume({ resume: () => pending.promise, clearProgress }));
      if (guard !== "admitted") persistPptBuilderJobPointer(pointer);
      else localStorage.setItem(pointer.storageKey, JSON.stringify({ jobId: "new-admitted-job" }));
      const raw = localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`);
      await act(async () => {
        if (completion === "null") pending.resolve(null);
        else pending.reject(new DOMException("Aborted", "AbortError"));
      });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(raw);
    });
  });

  describe.each([false, true])("shared job hook with stateful restoration (StrictMode=%s)", (strict) => {
    it.each([404, 410, "FAILED", "EXPIRED"] as const)("cleans a restored pointer after deferred %s", async (terminal) => {
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
      persistPptBuilderJobPointer(pointer);
      const jobId = "11111111-1111-4111-8111-111111111111";
      const statusUrl = `/api/ppt/jobs/${jobId}?chapterId=${CHAPTER_ID}`;
      const downloadUrl = `/api/ppt/jobs/${jobId}/download?chapterId=${CHAPTER_ID}`;
      localStorage.setItem(pointer.storageKey, JSON.stringify({ jobId, chapterId: CHAPTER_ID,
        meetingDate: MEETING_DATE, statusUrl, downloadUrl }));
      let respond!: (response: Response) => void;
      let signal!: AbortSignal;
      const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise<Response>((resolve, reject) => {
        // Like native fetch, reject a request already aborted by effect replay.
        if (init!.signal!.aborted) { reject(init!.signal!.reason); return; }
        respond = resolve;
        signal = init!.signal!;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }));
      const { result } = renderHook(() => {
        const job = usePptGenerationJob();
        const selection = useStatefulResume({ resume: job.resume, clearProgress: job.clearProgress });
        return { ...selection, progress: job.progress };
      }, { wrapper: strict ? StrictMode : undefined });
      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(statusUrl, expect.anything()));
      expect(result.current).toMatchObject({ mode: "manual", meetingDate: MEETING_DATE });
      expect(fetchMock.mock.calls.filter(([, init]) => !init!.signal!.aborted)).toHaveLength(1);
      expect(signal.aborted).toBe(false);
      await act(async () => {
        respond(typeof terminal === "number" ? new Response("{}", { status: terminal }) : new Response(JSON.stringify({
          jobId, chapterId: CHAPTER_ID, status: terminal, phase: terminal.toLowerCase(),
          queuePosition: null, slidesCount: null, slideKeys: [], filename: null, artifactSize: null, etag: null,
          createdAt: "2026-08-28T10:00:00Z", startedAt: "2026-08-28T10:00:00Z",
          completedAt: "2026-08-28T10:01:00Z", expiresAt: null, error: null, statusUrl, downloadUrl,
        }), { status: 200 }));
      });
      expect(result.current.progress.phase).toBe("error");
      expect(localStorage.getItem(pointer.storageKey)).toBeNull();
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
    });
  });

  it.each(["mode", "date", "chapter", "unmount"])("aborts real polling after a stateful %s change", async (selection) => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
    const raw = persistPptBuilderJobPointer(pointer);
    const jobId = "11111111-1111-4111-8111-111111111111";
    const statusUrl = `/api/ppt/jobs/${jobId}?chapterId=${CHAPTER_ID}`;
    const stored = JSON.stringify({ jobId, chapterId: CHAPTER_ID, meetingDate: MEETING_DATE, statusUrl,
      downloadUrl: `/api/ppt/jobs/${jobId}/download?chapterId=${CHAPTER_ID}` });
    localStorage.setItem(pointer.storageKey, stored);
    let signal!: AbortSignal;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise<Response>((_resolve, reject) => {
      signal = init!.signal!;
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const { result, unmount } = renderHook(() => {
      const job = usePptGenerationJob();
      return useStatefulResume({ resume: job.resume, clearProgress: job.clearProgress });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(statusUrl, expect.anything()));
    expect(result.current).toMatchObject({ mode: "manual", meetingDate: MEETING_DATE });
    expect(signal.aborted).toBe(false);
    await act(async () => {
      if (selection === "unmount") unmount();
      else if (selection === "mode") result.current.setMode("auto");
      else if (selection === "date") result.current.setMeetingDate("2026-09-04");
      else result.current.setChapter("chapter-2");
    });
    expect(signal.aborted).toBe(true);
    expect(localStorage.getItem(pointer.storageKey)).toBe(stored);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(raw);
  });

  it.each(["null", "abort"])("keeps a new intent while a real submit awaits 202 after old %s", async (completion) => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
    persistPptBuilderJobPointer(pointer);
    const gate = deferred();
    const jobId = "11111111-1111-4111-8111-111111111111";
    const statusUrl = `/api/ppt/jobs/${jobId}?chapterId=${CHAPTER_ID}`;
    if (completion === "abort") localStorage.setItem(pointer.storageKey, JSON.stringify({
      jobId, chapterId: CHAPTER_ID, meetingDate: MEETING_DATE, statusUrl,
      downloadUrl: `/api/ppt/jobs/${jobId}/download?chapterId=${CHAPTER_ID}`,
    }));
    let rejectPost!: (reason: unknown) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (init?.method === "POST") return new Promise<Response>((_resolve, reject) => { rejectPost = reject; });
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
    });
    const { result } = renderHook(() => {
      const job = usePptGenerationJob();
      const resumeJob = job.resume;
      const resume = useCallback(async (key: string, scope: { chapterId: string; meetingDate: string }) => {
        const resumed = await resumeJob(key, scope);
        await gate.promise;
        return resumed;
      }, [resumeJob]);
      useStatefulResume({ resume, clearProgress: job.clearProgress });
      return job;
    });
    if (completion === "abort") await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(statusUrl, expect.anything()));
    let submitted!: Promise<unknown>;
    let newer!: string | null;
    act(() => {
      // Forgetting the old job is supported; its aborted resume still settles.
      if (completion === "abort") result.current.reset();
      newer = persistPptBuilderJobPointer(pointer);
      submitted = result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: pointer.storageKey }).catch(() => null);
    });
    await act(async () => { gate.resolve(null); });
    expect(result.current.progress).toMatchObject({ phase: "queued", isPreparing: true });
    expect(localStorage.getItem(pointer.storageKey)).toBeNull();
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(newer);
    await act(async () => { rejectPost(new TypeError("End deferred POST")); await submitted; });
  });

  it.each(["auto", "manual"] as const)("resumes and retains a legacy %s record without rewriting it", async (mode) => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
    const raw = JSON.stringify(pointer);
    localStorage.setItem(`ppt-builder-current-job:${CHAPTER_ID}`, raw);
    const resume = vi.fn().mockResolvedValue({ status: "READY" });
    const options = resumeOptions(resume, mode);
    const { unmount } = renderHook(() => usePptBuilderJobResume(options));
    await act(async () => {});
    unmount();
    renderHook(() => usePptBuilderJobResume(options));
    await act(async () => {});
    expect(resume).toHaveBeenCalledTimes(2);
    expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(raw);
  });

  describe.each(["auto", "manual"] as const)("%s resume ownership", (mode) => {
    it.each(["null", "abort"])("preserves a newer same-scope intent before admission on old %s", async (completion) => {
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
      persistPptBuilderJobPointer(pointer);
      const pending = deferred();
      renderHook(() => usePptBuilderJobResume(resumeOptions(() => pending.promise, mode)));
      persistPptBuilderJobPointer(pointer);
      const newer = localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`);
      expect(localStorage.getItem(pointer.storageKey)).toBeNull();
      await act(async () => {
        if (completion === "null") pending.resolve(null);
        else pending.reject(new DOMException("Superseded by submit", "AbortError"));
      });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(newer);
    });

    it.each(["null", "abort"])("never deletes a pointer when none existed at resume start on %s", async (completion) => {
      const pending = deferred();
      renderHook(() => usePptBuilderJobResume(resumeOptions(() => pending.promise, mode)));
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
      persistPptBuilderJobPointer(pointer);
      const newer = localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`);
      await act(async () => {
        if (completion === "null") pending.resolve(null);
        else pending.reject(new DOMException("Aborted", "AbortError"));
      });
      expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(newer);
    });

    describe.each(["null", "abort"])("old %s completion", (completion) => {
      it.each(["mode", "date", "chapter", "unmount"])("ignores a canceled completion after %s round-trip", async (selection) => {
        const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
        persistPptBuilderJobPointer(pointer);
        const initial = localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`);
        const pending = deferred();
        const resume = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue({ status: "READY" });
        const options = resumeOptions(resume, mode);
        const { rerender, unmount } = renderHook(usePptBuilderJobResume, { initialProps: options });
        if (selection === "unmount") unmount();
        else {
          rerender({ ...options, ...(selection === "mode" ? { mode: mode === "auto" ? "manual" : "auto" }
            : selection === "date" ? { meetingDate: "2026-09-04" } : { selectedChapterId: "chapter-2" }) });
          rerender(options);
          expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
        }
        await act(async () => {
          if (completion === "null") pending.resolve(null);
          else pending.reject(new DOMException("Aborted", "AbortError"));
        });
        expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(initial);
      });
      it.each(["mode", "date", "chapter"])("preserves same-scope re-persist after %s round-trip", async (selection) => {
        const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
        persistPptBuilderJobPointer(pointer);
        const pending = deferred();
        const resume = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue({ status: "READY" });
        const options = resumeOptions(resume, mode);
        const { rerender } = renderHook(usePptBuilderJobResume, { initialProps: options });
        rerender({ ...options, ...(selection === "mode" ? { mode: mode === "auto" ? "manual" : "auto" }
          : selection === "date" ? { meetingDate: "2026-09-04" } : { selectedChapterId: "chapter-2" }) });
        rerender(options);
        persistPptBuilderJobPointer(pointer);
        const newer = localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`);
        await act(async () => {
          if (completion === "null") pending.resolve(null);
          else pending.reject(new DOMException("Aborted", "AbortError"));
        });
        expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(newer);
      });
    });
  });

  it("cleans an unchanged legacy pointer after a missing job", async () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "manual");
    localStorage.setItem(`ppt-builder-current-job:${CHAPTER_ID}`, JSON.stringify(pointer));
    const pending = deferred();
    renderHook(() => usePptBuilderJobResume(resumeOptions(() => pending.promise, "manual")));
    await act(async () => { pending.resolve(null); });
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
  });

  it("rebinds on chapter round-trip and date/mode changes with validated scope", () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    persistPptBuilderJobPointer(pointer);
    const resume = vi.fn().mockResolvedValue({ status: "READY" });
    const clearProgress = vi.fn();
    const options = { selectedChapterId: CHAPTER_ID, meetingDate: MEETING_DATE, mode: "auto" as "auto" | "manual", resume, clearProgress, setMode: vi.fn(), setMeetingDate: vi.fn() };
    const { rerender } = renderHook((props) => usePptBuilderJobResume(props), { initialProps: options });
    rerender({ ...options, selectedChapterId: "chapter-2" });
    rerender(options);
    expect(resume.mock.calls.filter(([key]) => key === pointer.storageKey)).toHaveLength(2);
    expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
    rerender({ ...options, meetingDate: "2026-09-04", mode: "manual" });
    expect(resume).toHaveBeenLastCalledWith(`ppt-builder-generation:${CHAPTER_ID}:2026-09-04:manual`, { chapterId: CHAPTER_ID, meetingDate: "2026-09-04" });
    const count = resume.mock.calls.length;
    rerender({ ...options, meetingDate: "" });
    rerender({ ...options, meetingDate: "2026-02-30" });
    expect(resume).toHaveBeenCalledTimes(count);
    expect(clearProgress).toHaveBeenCalled();
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();
  });

  it.each(["auto", "manual"] as const)(
    "resumes the current %s flow after reload with its chapter/date/mode key",
    async (mode) => {
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
      persistPptBuilderJobPointer(pointer);
      const resume = vi.fn().mockResolvedValue({ status: "READY" });
      const setMode = vi.fn();
      const setMeetingDate = vi.fn();

      render(
        <Harness
          resume={resume}
          setMode={setMode}
          setMeetingDate={setMeetingDate}
        />,
      );

      await waitFor(() => expect(resume).toHaveBeenCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE }));
      expect(setMode).toHaveBeenCalledWith(mode);
      expect(setMeetingDate).toHaveBeenCalledWith(MEETING_DATE);
      expect(pointer.storageKey).toBe(
        `ppt-builder-generation:${CHAPTER_ID}:${MEETING_DATE}:${mode}`,
      );
    },
  );

  it("clears a failed submission pointer only while it still names that job key", () => {
    const older = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    const newer = createPptBuilderJobPointer(CHAPTER_ID, "2026-09-04", "manual");
    const intent = persistPptBuilderJobPointer(newer);

    clearPptBuilderJobPointer(CHAPTER_ID, older.storageKey, intent);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();

    clearPptBuilderJobPointer(CHAPTER_ID, newer.storageKey, intent);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
  });

  it("retains the pointer when an admitted job record is still resumable", () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    const intent = persistPptBuilderJobPointer(pointer);
    localStorage.setItem(pointer.storageKey, JSON.stringify({ jobId: "job-1" }));

    clearPptBuilderJobPointer(CHAPTER_ID, pointer.storageKey, intent);

    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();
  });

  it("cannot clear a later same-scope intent using an older submission receipt", () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    const initial = persistPptBuilderJobPointer(pointer);
    const newer = persistPptBuilderJobPointer(pointer);
    expect(newer).not.toBe(initial);
    clearPptBuilderJobPointer(CHAPTER_ID, pointer.storageKey, initial);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBe(newer);
  });
});
