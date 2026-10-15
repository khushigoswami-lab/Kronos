import { StrictMode, useEffect, type ReactNode } from "react";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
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

// Keep completion consumers mounted independently of the definitions page.
async function departureMount(strict = false, withVariant = false) {
  let client!: QueryClient;
  let header!: ReturnType<typeof usePptAutoGenerate>;
  let selection!: ReturnType<typeof usePptAutoGenerate>;
  let page = true, headerVisible = true, enabled = true;
  function Page() { useSlideDefinitions("chapter", false, false, false, enabled); return null; }
  function Variant() { useSlideDefinitions("chapter", false, false, true); return null; }
  function DisabledUnowned() { useSlideDefinitions("chapter", true, false, false, false); return null; }
  function Header() {
    const value = usePptAutoGenerate();
    useEffect(() => { header = value; });
    return null;
  }
  function Scope() {
    const scoped = useQueryClient();
    const selected = usePptAutoGenerate();
    useEffect(() => { client = scoped; selection = selected; });
    if (!clients.includes(scoped)) {
      clients.push(scoped);
      scoped.setQueryData(key, data(2));
      scoped.setQueryData(["slide-definitions", "chapter", false, true], data(2));
      scoped.setQueryData(["slide-definitions", "chapter", true, false], data(2));
      scoped.setQueryData(["slide-definitions", "other", false, false], data(2));
    }
    return <>{page && <Page />}{headerVisible && <Header />}{withVariant && <Variant />}<DisabledUnowned /></>;
  }
  const tree = () => strict ? <StrictMode><Providers><Scope /></Providers></StrictMode> : <Providers><Scope /></Providers>;
  const view = render(tree());
  // Let StrictMode replay Providers cleanup and the initial page read before READY.
  await act(async () => { for (const read of reads) read.response.resolve(Response.json(data(2))); });
  act(() => {
    client.setQueryData(key, data(2));
    client.setQueryData(["slide-definitions", "chapter", false, true], data(2));
    client.setQueryData(["slide-definitions", "chapter", true, false], data(2));
    client.setQueryData(["slide-definitions", "other", false, false], data(2));
  });
  view.rerender(tree());
  reads = [];
  return { view, get client() { return client; }, get header() { return header; }, get selection() { return selection; },
    leave(disable = false) { if (disable) enabled = false; else page = false; view.rerender(tree()); },
    leaveHeader() { headerVisible = false; view.rerender(tree()); },
    rescope() { view.rerender(tree()); },
    remountPage() { page = true; enabled = true; view.rerender(tree()); } };
}

describe("departure reselection ownership lifecycle", () => {
  beforeEach(() => {
    const transport = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") { posts++; return Promise.resolve(Response.json({ ...job(), deduplicated: true }, { status: 202 })); }
      return transport(url, init);
    });
  });
  it.each([false, true].flatMap(strict => [false, true].flatMap(disable => ["old first", "old last"].map(order => [strict, disable, order] as const))))(
    "replaces the disabled owned read (StrictMode %s, disabled page %s, %s)", async (strict, disable, order) => {
      const mounted = await departureMount(strict);
      let settled = 0;
      const a = resume(mounted.header).then(value => { settled++; return value; });
      await waitFor(() => expect(reads).toHaveLength(1));
      const query = mounted.client.getQueryCache().find({ queryKey: key })!;
      mounted.leave(disable);
      expect(query.isActive()).toBe(false); expect(query.isDisabled()).toBe(true);
      expect(reads[0].signal.aborted).toBe(false);
      const b = generate(mounted.selection).then(value => { settled++; return value; });
      await waitFor(() => expect(reads).toHaveLength(2));
      expect(reads[0].signal.aborted).toBe(true);
      expect(reads[1].signal.aborted).toBe(false);
      if (order === "old first") await release(0, 9);
      expect(settled).toBe(0); expect(mounted.client.getQueryData(key)).toEqual(data(2));
      await release(1);
      expect((await a).error).toBeNull(); expect((await b).error).toBeNull();
      if (order === "old last") await release(0, 9);
      expect(settled).toBe(2); expect(posts).toBe(1);
      expect(mounted.client.getQueryData(key)).toEqual(data(1));
      expect(mounted.client.getQueryState(key)?.isInvalidated).toBe(false);
      expect(mounted.client.getQueryState(["slide-definitions", "chapter", false, true])?.isInvalidated).toBe(true);
      expect(mounted.client.getQueryData(["slide-definitions", "chapter", true, false])).toEqual(data(2));
      expect(mounted.client.getQueryState(["slide-definitions", "chapter", true, false])?.isInvalidated).toBe(true);
      expect(mounted.client.getQueryState(["slide-definitions", "other", false, false])?.isInvalidated).toBe(false);
      expect(query.getObserversCount()).toBe(disable ? 1 : 0);
    });

  it.each([false, true])("header unmount after transfer preserves the explicit lease (StrictMode %s)", async strict => {
    const mounted = await departureMount(strict);
    const a = resume(mounted.header); await waitFor(() => expect(reads).toHaveLength(1));
    mounted.leave();
    const b = generate(mounted.selection); await waitFor(() => expect(reads).toHaveLength(2));
    mounted.leaveHeader();
    expect((await a).error?.name).toBe("AbortError");
    expect(reads[1].signal.aborted).toBe(false);
    await release(0, 9); expect(mounted.client.getQueryData(key)).toEqual(data(2));
    await release(1); expect((await b).error).toBeNull();
    expect(mounted.client.getQueryData(key)).toEqual(data(1));
    expect(mounted.client.getQueryCache().find({ queryKey: key })!.getObserversCount()).toBe(0);
  });

  it("expiry after departure and replacement keeps the original deadline, releases observation and permits GC/remount", async () => {
    const mounted = await departureMount(); vi.useFakeTimers();
    const a = resume(mounted.header);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reads).toHaveLength(1); mounted.leave();
    const query = mounted.client.getQueryCache().find({ queryKey: key })!;
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(mounted.client.getQueryCache().find({ queryKey: key })).toBe(query);
    const b = generate(mounted.selection);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reads).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(4_999); });
    expect(reads[1].signal.aborted).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect((await a).error).toBeInstanceOf(PptNumberingRefreshError);
    expect((await b).error).toBeInstanceOf(PptNumberingRefreshError);
    expect(reads.every(read => read.signal.aborted)).toBe(true); expect(query.getObserversCount()).toBe(0);
    await release(0, 9); await release(1, 9);
    expect(mounted.client.getQueryData(key)).toEqual(data(2));
    expect((await generate(mounted.selection)).error).toBeNull(); expect(reads).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
    expect(mounted.client.getQueryCache().find({ queryKey: key })).toBeUndefined();
    mounted.remountPage();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(reads).toHaveLength(3);
    expect(mounted.client.getQueryCache().find({ queryKey: key })).not.toBe(query);
    await release(2); expect(mounted.client.getQueryData(key)).toEqual(data(1));
  });

  it.each(["clear", "unmount"])("zero consumers after %s leaves no owned inactive fetch to select", async leaving => {
    const mounted = await departureMount();
    const a = resume(mounted.header); await waitFor(() => expect(reads).toHaveLength(1));
    mounted.leave();
    if (leaving === "clear") act(() => mounted.header.clearProgress()); else mounted.leaveHeader();
    expect((await a).error?.name).toBe("AbortError"); expect(reads[0].signal.aborted).toBe(true);
    const query = mounted.client.getQueryCache().find({ queryKey: key })!;
    expect(query.getObserversCount()).toBe(0);
    expect((await generate(mounted.selection)).error).toBeNull();
    expect(reads).toHaveLength(1); expect(query.state.isInvalidated).toBe(true);
    await release(0, 9); expect(mounted.client.getQueryData(key)).toEqual(data(2));
    mounted.remountPage(); await waitFor(() => expect(reads).toHaveLength(2));
    await release(1); expect(mounted.client.getQueryData(key)).toEqual(data(1));
  });

  it("transfers leases when the old transport publishes during explicit selection", async () => {
    const mounted = await departureMount();
    let settlements = 0;
    const a = resume(mounted.header).then(value => { settlements++; return value; });
    await waitFor(() => expect(reads).toHaveLength(1)); mounted.leave();
    const query = mounted.client.getQueryCache().find({ queryKey: key })!;
    let replacement!: Promise<void>;
    // Enter explicit admission just before the fulfilled attempt's completion
    // handler runs. An await between invalidation and admission loses its leases.
    const stop = mounted.client.getQueryCache().subscribe(event => {
      if (event.type !== "updated" || event.query !== query || event.action.type !== "success") return;
      stop();
      queueMicrotask(() => queueMicrotask(() => {
        replacement = refreshPptChapterReads(mounted.client, "chapter", undefined, id, { explicitAdmission: true });
      }));
    });
    await release(0, 9);
    await waitFor(() => expect(reads).toHaveLength(2));
    expect(settlements).toBe(0); expect(query.state.isInvalidated).toBe(true);
    await release(1); await replacement;
    expect((await a).error).toBeNull(); expect(settlements).toBe(1);
    expect(mounted.client.getQueryData(key)).toEqual(data(1)); expect(query.getObserversCount()).toBe(0);
  });

  it.each(["auth", "chapter"])("departure ownership cannot cross the Providers %s boundary", async change => {
    const mounted = await departureMount();
    const oldClient = mounted.client;
    const a = resume(mounted.header); await waitFor(() => expect(reads).toHaveLength(1)); mounted.leave();
    if (change === "auth") scope.revision = "revoked"; else scope.chapter = "other";
    mounted.rescope();
    expect((await a).error?.name).toBe("AbortError"); expect(reads[0].signal.aborted).toBe(true);
    await release(0, 9); expect(oldClient.getQueryData(key)).toBeUndefined();
    // A distinct client with the same cache key has no claim to the old read.
    const fresh = mounted.client; expect(fresh).not.toBe(oldClient);
    expect((await generate(mounted.selection)).error).toBeNull();
    expect(reads).toHaveLength(1); expect(fresh.getQueryData(key)).toEqual(data(2));
    expect(fresh.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("refreshes a disabled owned variant alongside an active variant and awaits both", async () => {
    const mounted = await departureMount(false, true);
    const archivedKey = ["slide-definitions", "chapter", false, true];
    const inactiveKey = ["slide-definitions", "chapter", true, true];
    act(() => mounted.client.setQueryData(inactiveKey, data(2)));
    let settlements = 0;
    const a = resume(mounted.header).then(value => { settlements++; return value; });
    await waitFor(() => expect(reads).toHaveLength(2)); mounted.leave();
    expect(mounted.client.getQueryCache().find({ queryKey: key })!.isActive()).toBe(false);
    expect(mounted.client.getQueryCache().find({ queryKey: archivedKey })!.isActive()).toBe(true);
    const b = generate(mounted.selection).then(value => { settlements++; return value; });
    await waitFor(() => expect(reads).toHaveLength(4));
    expect(reads.slice(0, 2).every(read => read.signal.aborted)).toBe(true);
    await release(0, 9); await release(1, 9); expect(settlements).toBe(0);
    await release(2); expect(settlements).toBe(0);
    await release(3); expect((await a).error).toBeNull(); expect((await b).error).toBeNull();
    expect(mounted.client.getQueryData(key)).toEqual(data(1)); expect(mounted.client.getQueryData(archivedKey)).toEqual(data(1));
    expect(mounted.client.getQueryState(inactiveKey)?.isInvalidated).toBe(true);
    expect(mounted.client.getQueryData(inactiveKey)).toEqual(data(2)); expect(posts).toBe(1);
  });

  it("a failed disabled-owned replacement rejects both leases and retires its observer", async () => {
    const mounted = await departureMount();
    const a = resume(mounted.header); await waitFor(() => expect(reads).toHaveLength(1)); mounted.leave();
    const b = generate(mounted.selection); await waitFor(() => expect(reads).toHaveLength(2));
    vi.useFakeTimers();
    await act(async () => { reads[1].response.reject(new TypeError("private transport detail")); await vi.advanceTimersByTimeAsync(1_001); });
    expect(reads).toHaveLength(3);
    await act(async () => reads[2].response.reject(new TypeError("private transport detail")));
    for (const pending of [a, b]) {
      const outcome = await pending; expect(outcome.error).toBeInstanceOf(PptNumberingRefreshError);
      expect(outcome.error.message).not.toContain("private");
    }
    const query = mounted.client.getQueryCache().find({ queryKey: key })!;
    expect(query.getObserversCount()).toBe(0); expect(query.state.isInvalidated).toBe(true);
    await release(0, 9); expect(mounted.client.getQueryData(key)).toEqual(data(2));
    expect((await generate(mounted.selection)).error).toBeNull(); expect(reads).toHaveLength(3);
  });
});
