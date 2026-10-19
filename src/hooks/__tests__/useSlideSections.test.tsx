import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSlideSections } from "../useSlideSections";
import { STALE_LAYOUT_MESSAGE, useSlideLayoutSave } from "../useSlideLayoutSave";

const feedback = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: feedback }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
const operations = ["add", "rename", "reorder", "delete"] as const;
function setup(stale = false) {
  let serverRevision = "held";
  const requests: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return { ok: true, status: 200, json: async () => url.endsWith("/layout") ? { revision: serverRevision, definitions: [], sections: [{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }] } : { data: [{ id: "slide" }], sections: ["One", "Two"] } };
    const body = JSON.parse(String(init.body));
    requests.push({ method: init.method, body });
    if (stale || body.expectedRevision !== serverRevision) return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: "foreign" }) };
    serverRevision = "committed";
    return { ok: true, status: 200, json: async () => ({ sections: ["Two", "One"], revision: serverRevision }) };
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => {
    const layout = useSlideLayoutSave("chapter");
    const sections = useSlideSections("chapter", layout);
    return { layout, sections };
  }, { wrapper });
  return { ...hook, requests, client, fetcher, foreignWrite: () => { serverRevision = "foreign"; } };
}
function mutate(sections: ReturnType<typeof useSlideSections>, operation: typeof operations[number]) {
  if (operation === "add") return sections.addSection({ name: "Three" });
  if (operation === "rename") return sections.renameSection({ oldName: "One", newName: "First" });
  if (operation === "delete") return sections.deleteSection("Empty");
  return sections.reorderSections(["Two", "One"]);
}
describe("guarded section mutations", () => {
  it.each(operations)("%s sends the held revision and refreshes the paired layout revision", async operation => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    let error: unknown;
    await act(async () => {
      try { await mutate(hook.result.current.sections, operation); } catch (caught) { error = caught; }
    });
    expect(hook.requests[0].body.expectedRevision).toBe("held");
    expect(error).toBeUndefined();
    expect(hook.result.current.layout.getHeldRevision()).toBe("committed");
    hook.foreignWrite();
    await act(async () => { await expect(hook.result.current.layout.save([])).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.requests[1].body.expectedRevision).toBe("committed");
    hook.unmount(); hook.client.clear();
  });
  it.each(operations)("stale %s shows Reload guidance and preserves cached sections and revision", async operation => {
    const hook = setup(true);
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    const readsBefore = hook.fetcher.mock.calls.filter(([, init]) => !init?.method).length;
    await act(async () => { await expect(mutate(hook.result.current.sections, operation)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(feedback.error).toHaveBeenCalledWith(STALE_LAYOUT_MESSAGE);
    expect(hook.result.current.layout.getHeldRevision()).toBe("held");
    expect(hook.fetcher.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(readsBefore);
    expect(hook.result.current.sections.sections).toEqual(["One", "Two"]);
    hook.unmount(); hook.client.clear();
  });
});

// A removed generation guard must corrupt the new chapter here; a receipt
// baseline must disagree with the single response snapshot in the first test.
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function delayedSetup() {
  const response = deferred<{ ok: boolean; status: number; json: () => Promise<unknown> }>();
  const posted: Array<Record<string, unknown>> = [];
  let nextView = "A";
  const snapshot = (view: string) => ({ revision: `hash-${view}`, definitions: [{ id: "slide", displayOrder: 1, isEnabled: view !== "foreign", section: view }], sections: [{ id: view, order: 0, name: view }] });
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && url.endsWith("slide-sections")) return response.promise;
    if (init?.method === "POST") {
      posted.push(JSON.parse(String(init.body)));
      return { ok: true, status: 200, json: async () => snapshot(nextView) };
    }
    return { ok: true, status: 200, json: async () => url.endsWith("/layout") ? snapshot(nextView) : { data: [{ id: "slide" }], sections: [nextView] } };
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(({ chapter }) => {
    const layout = useSlideLayoutSave(chapter);
    const sections = useSlideSections(chapter, layout);
    return { layout, sections };
  }, { initialProps: { chapter: "A" }, wrapper });
  return { ...hook, response, posted, fetcher, client, snapshot, view: (value: string) => { nextView = value; } };
}

describe("section completion snapshot and generation", () => {
  it("section refresh pairs foreign B data with B revision and the later Save sends B revision", async () => {
    const hook = delayedSetup();
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    let mutation!: Promise<unknown>;
    act(() => { mutation = hook.result.current.sections.reorderSections(["A"]); });
    await waitFor(() => expect(hook.fetcher.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(true));
    const sectionReads = hook.fetcher.mock.calls.filter(([url, init]) => url.endsWith("slide-sections") && !init?.method).length;
    const layoutReads = hook.fetcher.mock.calls.filter(([url, init]) => url.endsWith("/layout") && !init?.method).length;
    hook.view("foreign");
    await act(async () => {
      hook.response.resolve({ ok: true, status: 200, json: async () => ({ revision: "hash-A", sections: ["A"] }) });
      await mutation;
    });
    expect(hook.fetcher.mock.calls.filter(([url, init]) => url.endsWith("slide-sections") && !init?.method), "section success must not independently fetch sections").toHaveLength(sectionReads);
    expect(hook.fetcher.mock.calls.filter(([url, init]) => url.endsWith("/layout") && !init?.method), "section success must read one paired snapshot").toHaveLength(layoutReads + 1);
    expect(hook.result.current.layout.layout, "section refresh must retain the paired B snapshot").toEqual(hook.snapshot("foreign"));
    expect(hook.result.current.layout.getHeldRevision(), "section baseline must come from refresh B, never mutation receipt A").toBe("hash-foreign");
    await act(async () => { await hook.result.current.layout.save(hook.result.current.layout.layout!.definitions); });
    expect(hook.posted[0].expectedRevision, "later Save must send displayed B revision").toBe("hash-foreign");
    hook.unmount(); hook.client.clear();
  });

  it.each(["A->B", "A->B->A", "unmount/remount"])("stale success after %s leaves the current baseline and snapshot unchanged", async transition => {
    const hook = delayedSetup();
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    let mutation!: Promise<unknown>;
    let mutationError: unknown;
    act(() => { mutation = hook.result.current.sections.reorderSections(["A"]).catch(error => { mutationError = error; }); });
    await waitFor(() => expect(hook.fetcher.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(true));
    hook.view("B"); hook.rerender({ chapter: "B" });
    await waitFor(() => expect(hook.result.current.layout.layout?.revision).toBe("hash-B"));
    if (transition === "A->B->A") {
      hook.view("new-A"); hook.rerender({ chapter: "A" });
      await waitFor(() => expect(hook.result.current.layout.layout?.revision).toBe("hash-new-A"));
    }
    const before = hook.result.current.layout.layout;
    const revision = hook.result.current.layout.getHeldRevision();
    const reads = hook.fetcher.mock.calls.length;
    const mounted = transition === "unmount/remount" ? renderHook(() => useSlideLayoutSave("B"), { wrapper: ({ children }) => <QueryClientProvider client={hook.client}>{children}</QueryClientProvider> }) : undefined;
    if (mounted) {
      hook.unmount();
      await waitFor(() => expect(mounted.result.current.ready).toBe(true));
    }
    feedback.success.mockClear(); feedback.error.mockClear();
    const readsBeforeCompletion = mounted ? hook.fetcher.mock.calls.length : reads;
    await act(async () => {
      hook.response.resolve({ ok: true, status: 200, json: async () => ({ revision: "late-A", sections: ["old-A"] }) });
      await mutation;
    });
    expect(mutationError, "stale section success must not reject into the current chapter").toBeUndefined();
    const layout = mounted ? mounted.result.current : hook.result.current.layout;
    expect(layout.layout, "stale section completion must preserve current snapshot").toEqual(before);
    expect(layout.ready, "stale section completion must preserve current editor readiness").toBe(true);
    expect(layout.getHeldRevision(), "stale section completion must preserve current baseline").toBe(revision);
    expect(hook.fetcher.mock.calls.length, "stale completion must not start refreshes").toBe(readsBeforeCompletion);
    expect(feedback.success, "stale completion must not toast in the current chapter").not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
    if (mounted) mounted.unmount(); else hook.unmount();
    hook.client.clear();
  });

  it.each(["add", "rename", "reorder", "delete"] as const)("stale %s error after A->B->A does not toast or change the new snapshot", async operation => {
    const hook = delayedSetup();
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    let mutation!: Promise<unknown>;
    act(() => { mutation = mutate(hook.result.current.sections, operation).catch(() => undefined); });
    await waitFor(() => expect(hook.fetcher.mock.calls.some(([, init]) => Boolean(init?.method))).toBe(true));
    hook.view("B"); hook.rerender({ chapter: "B" });
    await waitFor(() => expect(hook.result.current.layout.layout?.revision).toBe("hash-B"));
    hook.view("new-A"); hook.rerender({ chapter: "A" });
    await waitFor(() => expect(hook.result.current.layout.layout?.revision).toBe("hash-new-A"));
    feedback.success.mockClear(); feedback.error.mockClear();
    const before = hook.result.current.layout.layout;
    await act(async () => {
      hook.response.resolve({ ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT" }) });
      await mutation;
    });
    expect(feedback.error, "stale section errors must not toast for the new generation").not.toHaveBeenCalled();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(hook.result.current.layout.layout).toBe(before);
    expect(hook.result.current.layout.getHeldRevision()).toBe("hash-new-A");
    hook.unmount(); hook.client.clear();
  });
});
