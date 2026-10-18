import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STALE_LAYOUT_MESSAGE, useSlideLayoutSave } from "../useSlideLayoutSave";

afterEach(() => vi.unstubAllGlobals());
const draft = [{ id: "b", displayOrder: 1, isEnabled: false, section: "Two" }, { id: "a", displayOrder: 2, isEnabled: true, section: "One" }];
function setup() {
  let revision = "r1";
  const refetch = vi.fn(async (): Promise<void> => undefined);
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const body = JSON.parse(options.body as string);
      if (body.expectedRevision !== revision) return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: revision }) };
      revision = revision === "r1" ? "r2" : "r3";
    }
    return { ok: true, status: 200, json: async () => ({ revision }) };
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  vi.spyOn(client, "refetchQueries").mockImplementation(refetch);
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(({ chapterId }) => useSlideLayoutSave(chapterId), { initialProps: { chapterId: "chapter" }, wrapper });
  return { ...hook, fetcher, refetch, client, changeElsewhere: () => { revision = "elsewhere"; }, ownChange: () => { revision = "own-write"; } };
}

describe("02E layout save hook", () => {
  it("section adapter adopts a server revision without refreshing or blessing a foreign write", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.result.current.getHeldRevision()).toBe("r1");
    hook.ownChange();
    act(() => { hook.result.current.adoptServerRevision("own-write"); });
    expect(hook.refetch).toHaveBeenCalledTimes(1);
    hook.changeElsewhere();
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    const post = hook.fetcher.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string).expectedRevision).toBe("own-write");
    hook.unmount(); hook.client.clear();
  });
  it("toggle adopts only the server-confirmed revision, then drag and two Saves succeed", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    await act(async () => { await hook.result.current.toggle("a", false); });
    await act(async () => { await hook.result.current.save(draft); });
    await act(async () => { await hook.result.current.save(draft); });
    const posts = hook.fetcher.mock.calls.filter(([, options]) => options?.method === "POST");
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ expectedRevision: "r1", changes: [{ id: "a", isEnabled: false }] });
    expect(JSON.parse(posts[1][1]!.body as string).expectedRevision).toBe("r2");
    expect(hook.result.current.isStale).toBe(false);
    hook.unmount(); hook.client.clear();
  });
  it("never absorbs a foreign change during toggle; keeps the draft and requires Reload", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    const before = structuredClone(draft);
    hook.changeElsewhere();
    await act(async () => { await expect(hook.result.current.toggle("a", false)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.result.current.isStale).toBe(true);
    expect(draft).toEqual(before);
    expect(hook.refetch).toHaveBeenCalledTimes(1);
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    hook.unmount(); hook.client.clear();
  });
  it("a foreign write after the toggle commits is not absorbed: the drag Save still gets 409", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    const transport = hook.fetcher.getMockImplementation()!;
    hook.fetcher.mockImplementationOnce(async (...args) => {
      const response = await transport(...args);
      const body = await response.json();
      if (!("revision" in body)) throw new Error("Toggle must succeed before the foreign write");
      const revision = body.revision;
      hook.changeElsewhere();
      return { ok: true, status: 200, json: async () => ({ revision }) };
    });
    await act(async () => { await hook.result.current.toggle("a", false); });
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.result.current.isStale).toBe(true);
    hook.unmount(); hook.client.clear();
  });
  it("clean structural writes refetch layout data and revision before the next Save", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    await act(async () => { await hook.result.current.withStructuralLayoutWrite(async () => { hook.ownChange(); }); });
    expect(hook.refetch).toHaveBeenCalledTimes(2);
    await act(async () => { await hook.result.current.save(draft); });
    const post = hook.fetcher.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string).expectedRevision).toBe("own-write");
    hook.unmount(); hook.client.clear();
  });
  it("Fix A: sends one atomic POST, waits for refresh, and supports two saves in a row", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    await act(async () => { await hook.result.current.save(draft); });
    await act(async () => { await hook.result.current.save([...draft].reverse().map((s, i) => ({ ...s, displayOrder: i + 1 }))); });
    const posts = hook.fetcher.mock.calls.filter(([, options]) => options?.method === "POST");
    expect(posts).toHaveLength(2);
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ expectedRevision: "r1", changes: draft });
    expect(JSON.parse(posts[1][1]!.body as string).expectedRevision).toBe("r2");
    expect(hook.result.current.isStale).toBe(false);
    hook.unmount(); hook.client.clear();
  });
  it("retains the old revision on conflict, preserves the caller's draft, and requires Reload", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    const before = structuredClone(draft);
    hook.changeElsewhere();
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(draft).toEqual(before);
    expect(hook.result.current.isStale).toBe(true);
    expect(hook.result.current.error).toBe("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    expect(hook.refetch).toHaveBeenCalledTimes(1);
    await act(async () => { await hook.result.current.reload(); });
    expect(hook.result.current.isStale).toBe(false);
    await act(async () => { await hook.result.current.save(draft); });
    const posts = hook.fetcher.mock.calls.filter(([, options]) => options?.method === "POST");
    expect(JSON.parse(posts[1][1]!.body as string).expectedRevision).toBe("elsewhere");
    hook.unmount(); hook.client.clear();
  });
  it("does not adopt a revision that changed while the displayed slides were fetched", async () => {
    const hook = setup();
    // First snapshot is r1; fetching slide data observes a concurrent writer.
    hook.refetch.mockImplementationOnce(async () => { hook.changeElsewhere(); });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.refetch).toHaveBeenCalledTimes(2);
    await act(async () => { await hook.result.current.save(draft); });
    const post = hook.fetcher.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string).expectedRevision).toBe("elsewhere");
    hook.unmount(); hook.client.clear();
  });
  it("stays pending until the authoritative cache is refreshed", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    let release!: () => void;
    hook.refetch.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    let saving!: Promise<void>;
    act(() => { saving = hook.result.current.save(draft); });
    await waitFor(() => expect(release).toBeTypeOf("function"));
    expect(hook.result.current.isPending).toBe(true);
    await act(async () => { release(); await saving; });
    expect(hook.result.current.isPending).toBe(false);
    hook.unmount(); hook.client.clear();
  });
  it("keeps the draft and blocks another save if refresh fails after commit", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    hook.refetch.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow("saved"); });
    expect(hook.result.current.ready).toBe(false);
    expect(hook.result.current.error).toContain("saved");
    await act(async () => { await hook.result.current.reload(); });
    expect(hook.result.current.ready).toBe(true);
    hook.unmount(); hook.client.clear();
  });
});
