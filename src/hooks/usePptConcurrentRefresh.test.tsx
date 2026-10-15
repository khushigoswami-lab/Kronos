import { StrictMode, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { useSlideDefinitions } from "./useSlideDefinitions";
import { usePptAutoGenerate } from "./usePptAutoGenerate";
import { PptNumberingRefreshError, refreshPptChapterReads } from "@/lib/ppt/refresh-chapter-reads";

const scope = vi.hoisted(() => ({ chapter: "chapter", revision: "allowed" }));
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({ status: "authenticated", data: { user: { id: "actor", role: "SUPER_ADMIN", permissionRevision: scope.revision } } }) }));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("@/contexts/ChapterContext", () => ({ ChapterProvider: ({ children }: { children: ReactNode }) => children,
  useChapterContext: () => ({ selectedChapterId: scope.chapter }) }));

const id = "11111111-1111-4111-8111-111111111111";
const nextId = "22222222-2222-4222-8222-222222222222";
const input = { chapterId: "chapter", meetingDate: "2026-10-14" };
const key = ["slide-definitions", "chapter", false, false];
const data = (start: number) => ({ data: [], sections: [], numbering: { a: { start, end: start } }, numberingStale: start !== 1 });
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function job(jobId = id) {
  return { jobId, chapterId: "chapter", status: "READY", phase: "ready", queuePosition: null,
    slidesCount: 2, slideKeys: ["a", "b"], filename: "meeting.zip", artifactSize: 123, etag: jobId,
    createdAt: "2026-10-14T08:00:00Z", startedAt: null, completedAt: "2026-10-14T08:01:00Z",
    expiresAt: "2026-10-16T08:01:00Z", error: null,
    statusUrl: `/api/ppt/jobs/${jobId}?chapterId=chapter`, downloadUrl: `/api/ppt/jobs/${jobId}/download?chapterId=chapter` };
}
let clients: QueryClient[], reads: { signal: AbortSignal; response: ReturnType<typeof deferred<Response>> }[], posts: number;
beforeEach(() => {
  clients = []; reads = []; posts = 0; scope.chapter = "chapter"; scope.revision = "allowed";
  localStorage.clear(); onlineManager.setOnline(true);
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("slide-definitions?")) {
      const response = deferred<Response>(); reads.push({ signal: init!.signal as AbortSignal, response });
      return response.promise; // Intentionally ignores abort; cache must fence late responses.
    }
    if (init?.method === "POST") posts++;
    return Response.json(job(String(url).includes(nextId) ? nextId : id));
  });
});
afterEach(() => { cleanup(); clients.forEach(client => client.clear()); onlineManager.setOnline(true); vi.useRealTimers(); vi.unstubAllGlobals(); });
function mount(strict = false, variants = false, cached = true) {
  const wrapper = ({ children }: { children: ReactNode }) => strict
    ? <StrictMode><Providers>{children}</Providers></StrictMode> : <Providers>{children}</Providers>;
  return renderHook(() => {
    const client = useQueryClient();
    if (!clients.includes(client)) {
      clients.push(client);
      if (cached) client.setQueryData(key, data(2));
      client.setQueryData(["slide-definitions", "other", false, false], data(2));
      client.setQueryData(["slide-definitions", "chapter", false, true], data(2));
    }
    return { client, a: usePptAutoGenerate(), b: usePptAutoGenerate(), slides: useSlideDefinitions(scope.chapter),
      variant: useSlideDefinitions(scope.chapter, true, false, true, variants) };
  }, { wrapper });
}
function resume(hook: ReturnType<typeof usePptAutoGenerate>, jobId = id) {
  const ready = job(jobId);
  localStorage.setItem("ppt-generation:chapter:2026-10-14", JSON.stringify({ ...input, jobId, statusUrl: ready.statusUrl, downloadUrl: ready.downloadUrl }));
  let pending!: ReturnType<typeof hook.resume>;
  act(() => { pending = hook.resume(input); });
  return pending.then(value => ({ value, error: null }), error => ({ value: null, error }));
}
async function release(index: number, start = 1) {
  await act(async () => reads[index].response.resolve(Response.json(data(start))));
}
function generate(hook: ReturnType<typeof usePptAutoGenerate>) {
  let pending!: ReturnType<typeof hook.generate>;
  act(() => { pending = hook.generate(input); });
  return pending.then(value => ({ value, error: null }), error => ({ value: null, error }));
}

describe("explicit reselection with actual Providers", () => {
  it.each([id, nextId])("two explicit admissions transfer leases to the latest read (job %s)", async secondId => {
    const transport = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts++;
        return Promise.resolve(Response.json({ ...job(posts === 1 ? id : secondId), deduplicated: true }, { status: 202 }));
      }
      return transport(url, init);
    });
    const { result } = mount();
    let settled = 0;
    const a = generate(result.current.a).then(value => { settled++; return value; });
    await waitFor(() => expect(reads).toHaveLength(1));
    const b = generate(result.current.b).then(value => { settled++; return value; });
    await waitFor(() => expect(reads).toHaveLength(2));
    expect(reads[0].signal.aborted).toBe(true);
    await release(0, 9);
    expect(settled).toBe(0);
    expect(result.current.client.getQueryData(key)).toEqual(data(2));
    await release(1);
    expect((await a).error).toBeNull(); expect((await b).error).toBeNull();
    expect(settled).toBe(2); expect(posts).toBe(2);
    expect(result.current.client.getQueryData(key)).toEqual(data(1));
  });
  it("same-job explicit reselection transfers resume leases but keeps the original deadline", async () => {
    const transport = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") { posts++; return Promise.resolve(Response.json({ ...job(), deduplicated: true }, { status: 202 })); }
      return transport(url, init);
    });
    const { result } = mount(); vi.useFakeTimers();
    const a = resume(result.current.a);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    const b = generate(result.current.b);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reads).toHaveLength(2);
    expect(reads[0].signal.aborted).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_001); });
    expect((await a).error).toBeInstanceOf(PptNumberingRefreshError);
    expect((await b).error).toBeInstanceOf(PptNumberingRefreshError);
    expect(reads.every(read => read.signal.aborted)).toBe(true);
    expect(posts).toBe(1);
  });
});
describe("shared READY refresh with actual Providers", () => {
  it.each([false, true])("two same-job consumers await the same qualified read (StrictMode %s)", async strict => {
    const { result } = mount(strict);
    const a = resume(result.current.a);
    await waitFor(() => expect(reads).toHaveLength(1));
    const b = resume(result.current.b);
    await waitFor(() => expect(result.current.b.progress.phase).toBe("done"));
    await act(async () => {});
    expect(reads[0].signal.aborted).toBe(false);
    expect(reads).toHaveLength(1);
    await release(0);
    expect((await a).error).toBeNull(); expect((await b).error).toBeNull(); expect(posts).toBe(0);
  });
  it("offline READY recovers under actual Providers defaults without resubmitting", async () => {
    onlineManager.setOnline(false);
    const { result } = mount();
    expect(result.current.client.getDefaultOptions().queries?.refetchOnReconnect).toBe(false);
    const pending = resume(result.current.a);
    await act(async () => { expect((await pending).error).toBeInstanceOf(PptNumberingRefreshError); });
    expect(result.current.a.progress.downloadUrl).toBe(job().downloadUrl);
    expect(result.current.client.getQueryData(key)).toEqual(data(2));
    expect(result.current.client.getQueryState(key)?.isInvalidated).toBe(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads).toHaveLength(1));
    await release(0);
    await waitFor(() => expect(result.current.slides.data).toEqual(data(1)));
    expect(posts).toBe(0);
  });
  it("different READY generation replaces the read and both consumers await replacement", async () => {
    const { result } = mount();
    const a = resume(result.current.a); await waitFor(() => expect(reads).toHaveLength(1));
    const b = resume(result.current.b, nextId); await waitFor(() => expect(reads).toHaveLength(2));
    expect(reads[0].signal.aborted).toBe(true);
    await release(0, 9); expect(result.current.client.getQueryData(key)).toEqual(data(2));
    await release(1);
    expect((await a).error).toBeNull(); expect((await b).error).toBeNull();
    expect(result.current.client.getQueryData(key)).toEqual(data(1));
  });
  it.each(["a", "b"] as const)("leaving consumer %s cannot cancel the other's read", async leaving => {
    const { result } = mount();
    const a = resume(result.current.a); await waitFor(() => expect(reads).toHaveLength(1));
    const b = resume(result.current.b); await waitFor(() => expect(result.current.b.progress.phase).toBe("done"));
    await act(async () => {});
    act(() => result.current[leaving].clearProgress());
    expect((await (leaving === "a" ? a : b)).error?.name).toBe("AbortError");
    expect(reads.at(-1)!.signal.aborted).toBe(false);
    await release(reads.length - 1);
    expect((await (leaving === "a" ? b : a)).error).toBeNull();
  });
  it.each(["clear", "unmount", "auth", "chapter"])("last consumer leaving via %s fences the old response", async change => {
    const view = mount(); const { result } = view;
    const a = resume(result.current.a); await waitFor(() => expect(reads).toHaveLength(1));
    const oldClient = result.current.client;
    if (change === "clear") act(() => result.current.a.clearProgress());
    else if (change === "unmount") view.unmount();
    else { if (change === "auth") scope.revision = "revoked"; else scope.chapter = "other"; view.rerender(); }
    expect((await a).error?.name).toBe("AbortError");
    expect(reads[0].signal.aborted).toBe(true); await release(0);
    expect(oldClient.getQueryData(key)).not.toEqual(data(1));
  });
  it.each([false, true])("external cancellation rejects sanitized (unqualified replacement %s)", async replacement => {
    const { result } = mount(); const a = resume(result.current.a);
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => {
      await result.current.client.cancelQueries({ queryKey: key });
      if (replacement) void result.current.client.refetchQueries({ queryKey: key });
    });
    expect((await a).error).toBeInstanceOf(PptNumberingRefreshError);
    if (replacement) await release(1);
    await release(0, 9); expect(result.current.client.getQueryData(key)).toEqual(data(replacement ? 1 : 2));
  });
  it("external cancellation followed immediately by qualified READY replacement transfers ownership", async () => {
    const { result } = mount();
    const a = resume(result.current.a); await waitFor(() => expect(reads).toHaveLength(1));
    let replacement!: Promise<void>;
    act(() => {
      void result.current.client.cancelQueries({ queryKey: key });
      replacement = refreshPptChapterReads(result.current.client, "chapter", undefined, nextId);
    });
    await waitFor(() => expect(reads).toHaveLength(2));
    await release(1); await replacement;
    expect((await a).error).toBeNull(); await release(0, 9);
    expect(result.current.client.getQueryData(key)).toEqual(data(1));
  });
  it("a failed qualifying replacement rejects every remaining consumer sanitized", async () => {
    const { result } = mount(); const a = resume(result.current.a);
    await waitFor(() => expect(reads).toHaveLength(1)); const b = resume(result.current.b, nextId);
    await waitFor(() => expect(reads).toHaveLength(2));
    // Exhaust production retry=1 using fake time, never a custom QueryClient.
    vi.useFakeTimers();
    await act(async () => { reads[1].response.reject(new TypeError("private failure")); await vi.advanceTimersByTimeAsync(1001); });
    expect(reads).toHaveLength(3);
    await act(async () => reads[2].response.reject(new TypeError("private failure")));
    for (const pending of [a, b]) { const outcome = await pending; expect(outcome.error).toBeInstanceOf(PptNumberingRefreshError); expect(outcome.error.message).not.toContain("private"); }
  });
  it("replacement does not extend the first ownership deadline", async () => {
    const { result } = mount(); vi.useFakeTimers(); const a = resume(result.current.a);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    const b = resume(result.current.b, nextId);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_001); });
    expect((await a).error).toBeInstanceOf(PptNumberingRefreshError);
    expect((await b).error).toBeInstanceOf(PptNumberingRefreshError);
    expect(reads.every(read => read.signal.aborted)).toBe(true); expect(reads).toHaveLength(2);
  });
  it.each([false, true])("simultaneous consumers supersede initial read (cached inflight %s)", async cached => {
    const { result } = mount(false, false, cached);
    if (cached) act(() => { void result.current.client.refetchQueries({ queryKey: key }); });
    await waitFor(() => expect(reads).toHaveLength(1));
    const a = resume(result.current.a), b = resume(result.current.b);
    await waitFor(() => expect(reads).toHaveLength(2));
    expect(reads[0].signal.aborted).toBe(true);
    expect(reads[1].signal.aborted).toBe(false);
    await release(0, 9);
    expect(result.current.client.getQueryData(key)).toEqual(cached ? data(2) : undefined);
    await release(1);
    expect((await a).error).toBeNull(); expect((await b).error).toBeNull();
  });
  it("all active variants refresh, inactive variants stale, other chapter untouched", async () => {
    const { result } = mount(false, true); await waitFor(() => expect(reads).toHaveLength(1));
    const a = resume(result.current.a); await waitFor(() => expect(reads).toHaveLength(3));
    expect(reads[0].signal.aborted).toBe(true); await release(1); await release(2);
    expect((await a).error).toBeNull();
    expect(result.current.client.getQueryState(["slide-definitions", "chapter", false, true])?.isInvalidated).toBe(true);
    expect(result.current.client.getQueryState(["slide-definitions", "other", false, false])?.isInvalidated).toBe(false);
  });
});
