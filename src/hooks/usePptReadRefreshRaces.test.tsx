import { StrictMode, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePptAutoGenerate } from "./usePptAutoGenerate";
import { useSlideDefinitions } from "./useSlideDefinitions";
import { PptNumberingRefreshError } from "@/lib/ppt/refresh-chapter-reads";

const id = "11111111-1111-4111-8111-111111111111";
const input = { chapterId: "chapter", meetingDate: "2026-10-14" };
const key = ["slide-definitions", "chapter", false, false];
const storedKey = "ppt-generation:chapter:2026-10-14";
const readyJob = {
  jobId: id, chapterId: "chapter", status: "READY", phase: "ready", queuePosition: null,
  slidesCount: 2, slideKeys: ["a", "b"], filename: "meeting.zip", artifactSize: 123,
  etag: "ready", createdAt: "2026-10-14T08:00:00Z", startedAt: null,
  completedAt: "2026-10-14T08:01:00Z", expiresAt: "2026-10-16T08:01:00Z", error: null,
  statusUrl: `/api/ppt/jobs/${id}?chapterId=chapter`,
  downloadUrl: `/api/ppt/jobs/${id}/download?chapterId=chapter`,
};
function data(start: number) {
  return { data: [], sections: [], numbering: { a: { start, end: start } }, numberingStale: start !== 1 };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
let client: QueryClient;
let ready: boolean;
let submissions: number;
let reads: { afterReady: boolean; signal: AbortSignal; response: ReturnType<typeof deferred<Response>> }[];

beforeEach(() => {
  onlineManager.setOnline(true);
  ready = false; submissions = 0; reads = [];
  localStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("slide-definitions?")) {
      const response = deferred<Response>();
      reads.push({ afterReady: ready, signal: init?.signal as AbortSignal, response });
      // Deliberately ignore abort to prove a late transport cannot overwrite cache.
      return response.promise;
    }
    if (String(url) === "/api/ppt/auto-generate") submissions++;
    ready = true;
    return String(url).includes("auto-generate")
      ? Response.json({ ...readyJob, deduplicated: true }, { status: 202 })
      : Response.json(readyJob);
  });
});
afterEach(() => {
  cleanup(); client.clear(); onlineManager.setOnline(true);
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});
function mount(strict = false, variants = false) {
  const wrapper = ({ children }: { children: ReactNode }) => {
    const provider = <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return strict ? <StrictMode>{provider}</StrictMode> : provider;
  };
  return renderHook(() => ({
    generation: usePptAutoGenerate({ pollDelaysMs: [1], jitterRatio: 0 }),
    slides: useSlideDefinitions("chapter"),
    variant: useSlideDefinitions("chapter", true, false, true, variants),
  }), { wrapper });
}
function start(generation: ReturnType<typeof usePptAutoGenerate>, resumed: boolean) {
  if (resumed) localStorage.setItem(storedKey, JSON.stringify({ jobId: id, ...input,
    statusUrl: readyJob.statusUrl, downloadUrl: readyJob.downloadUrl }));
  let pending!: ReturnType<typeof generation.resume>;
  act(() => { pending = resumed ? generation.resume(input) : generation.generate(input); });
  return pending.then(
    value => ({ value, error: null }), error => ({ value: null, error }),
  );
}
async function release(index: number, start = 1) {
  await act(async () => { reads[index].response.resolve(Response.json(data(start))); });
}

describe("READY requires a real post-READY read with actual hooks", () => {
  it.each([false, true].flatMap(resumed => [false, true].map(strict => [resumed, strict] as const)))("supersedes a no-cache initial GET and awaits the new GET (resume %s, StrictMode %s)", async (resumed, strict) => {
    const { result } = mount(strict);
    await waitFor(() => expect(reads.length).toBeGreaterThan(0));
    const before = reads.length;
    expect(result.current.slides.data).toBeUndefined();
    let completed = false;
    const pending = start(result.current.generation, resumed).then(value => { completed = true; return value; });
    await waitFor(() => expect(result.current.generation.progress.phase).toBe("done"));
    // Old code resolves READY using GET #1; a true refresh must start GET #2 now.
    await waitFor(() => expect(reads).toHaveLength(before + 1));
    expect(reads.slice(0, before).every(read => !read.afterReady && read.signal.aborted)).toBe(true);
    expect(reads[before].afterReady).toBe(true);
    for (let index = 0; index < before; index++) await release(index, 2);
    expect(completed).toBe(false);
    expect(client.getQueryData(key)).toBeUndefined();
    await release(before);
    const outcome = await pending;
    expect(outcome.error).toBeNull();
    await waitFor(() => expect(result.current.slides.data?.numbering?.a.start).toBe(1));
    expect(submissions).toBe(resumed ? 0 : 1);
  });

  it.each([false, true])("offline READY surfaces sanitized refresh error, preserves download, reconnect reads without resubmit (resume %s)", async resumed => {
    client.setQueryData(key, data(2));
    onlineManager.setOnline(false);
    const { result } = mount();
    expect(client.getQueryState(key)?.fetchStatus).toBe("paused");
    let outcome!: Awaited<ReturnType<typeof start>>;
    await act(async () => { outcome = await start(result.current.generation, resumed); });
    expect(outcome.error).toBeInstanceOf(PptNumberingRefreshError);
    expect(outcome.error.message).not.toMatch(/private|503|secret/);
    expect(reads).toHaveLength(0);
    expect(result.current.generation.progress).toMatchObject({ phase: "done", downloadUrl: readyJob.downloadUrl });
    expect(localStorage.getItem(storedKey)).not.toBeNull();
    expect(client.getQueryData(key)).toMatchObject(data(2));
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads).toHaveLength(1));
    expect(reads[0].afterReady).toBe(true);
    await release(0);
    await waitFor(() => expect(result.current.slides.data?.numbering?.a.start).toBe(1));
    expect(submissions).toBe(resumed ? 0 : 1);
  });

  it("refreshes every active chapter variant, marks inactive variants stale, leaves other chapters alone", async () => {
    client.setQueryData(["slide-definitions", "chapter", false, true], data(2));
    client.setQueryData(["slide-definitions", "other", false, false], data(2));
    const { result } = mount(false, true);
    await waitFor(() => expect(reads).toHaveLength(2));
    const pending = start(result.current.generation, false);
    await waitFor(() => expect(reads).toHaveLength(4));
    expect(reads.slice(0, 2).every(read => read.signal.aborted)).toBe(true);
    await release(2); await release(3);
    expect((await pending).error).toBeNull();
    await release(0, 2); await release(1, 2);
    expect(client.getQueryData(key)).toMatchObject(data(1));
    expect(client.getQueryData(["slide-definitions", "chapter", true, true])).toMatchObject(data(1));
    expect(client.getQueryState(["slide-definitions", "chapter", false, true])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["slide-definitions", "other", false, false])?.isInvalidated).toBe(false);
    expect(reads).toHaveLength(4);
  });

  it.each(["clear", "unmount"])("aborts READY read on %s and ignores its late response", async change => {
    const view = mount();
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0, 2);
    const pending = start(view.result.current.generation, false);
    await waitFor(() => expect(reads).toHaveLength(2));
    if (change === "unmount") view.unmount();
    else act(() => view.result.current.generation.clearProgress());
    const outcome = await pending;
    expect(outcome.error?.name).toBe("AbortError");
    expect(reads[1].signal.aborted).toBe(true);
    await release(1);
    expect(client.getQueryData(key)).toMatchObject(data(2));
  });

  it("bounds a stalled read, aborts its transport and retains READY on network loss", async () => {
    const { result } = mount();
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0, 2);
    vi.useFakeTimers();
    const pending = start(result.current.generation, false);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reads).toHaveLength(2);
    act(() => onlineManager.setOnline(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(15_001); });
    const outcome = await pending;
    expect(outcome.error).toBeInstanceOf(PptNumberingRefreshError);
    expect(reads.at(-1)?.signal.aborted).toBe(true);
    expect(result.current.generation.progress.phase).toBe("done");
    expect(submissions).toBe(1);
  });

  it("lost network rejects the read, then reconnect refreshes without repeating generation", async () => {
    const { result } = mount();
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0, 2);
    const pending = start(result.current.generation, false);
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => {
      onlineManager.setOnline(false);
      reads[1].response.reject(new TypeError("private network details"));
    });
    expect((await pending).error).toBeInstanceOf(PptNumberingRefreshError);
    expect(result.current.generation.progress).toMatchObject({ phase: "done", downloadUrl: readyJob.downloadUrl });
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads).toHaveLength(3));
    await release(2);
    await waitFor(() => expect(result.current.slides.data?.numbering?.a.start).toBe(1));
    expect(submissions).toBe(1);
  });

  it("an obsolete completion cannot cancel a newer post-READY refresh", async () => {
    const { result } = mount();
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0, 2);
    const old = start(result.current.generation, false);
    await waitFor(() => expect(reads).toHaveLength(2));
    const current = start(result.current.generation, true);
    await waitFor(() => expect(reads).toHaveLength(3));
    expect((await old).error?.name).toBe("AbortError");
    expect(reads[1].signal.aborted).toBe(true);
    expect(reads[2].signal.aborted).toBe(false);
    await release(1, 2);
    expect(reads[2].signal.aborted).toBe(false);
    await release(2);
    expect((await current).error).toBeNull();
    expect(client.getQueryData(key)).toMatchObject(data(1));
    expect(submissions).toBe(1);
  });

  it("external query cancellation cannot turn a canceled refresh into stale success", async () => {
    const { result } = mount();
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0, 2);
    const pending = start(result.current.generation, false);
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { await client.cancelQueries({ queryKey: key }); });
    expect((await pending).error).toBeInstanceOf(PptNumberingRefreshError);
    expect(reads[1].signal.aborted).toBe(true);
    await release(1);
    expect(client.getQueryData(key)).toMatchObject(data(2));
    expect(result.current.generation.progress.phase).toBe("done");
  });
});
