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
    return { ok: true, status: 200, json: async () => ({ revision, definitions: draft, sections: [{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }] }) };
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(["slide-definitions", "chapter", false, false], { data: draft });
  vi.spyOn(client, "refetchQueries").mockImplementation(refetch);
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(({ chapterId }) => useSlideLayoutSave(chapterId), { initialProps: { chapterId: "chapter" }, wrapper });
  return { ...hook, fetcher, refetch, client, changeElsewhere: () => { revision = "elsewhere"; }, ownChange: () => { revision = "own-write"; } };
}

describe("02E layout save hook", () => {
  it("ABA refresh displays the response snapshot with its revision, then rejects a stale Save", async () => {
    let live = "A";
    let getCount = 0;
    const snapshots = {
      A: { revision: "hash-A", definitions: [{ id: "a", displayOrder: 1, isEnabled: true, section: "One" }], sections: [{ id: "One", order: 0, name: "One" }] },
      B: { revision: "hash-B", definitions: [{ id: "a", displayOrder: 1, isEnabled: false, section: "Two" }], sections: [{ id: "Two", order: 0, name: "Two" }] },
    };
    let release!: () => void;
    const barrier = new Promise<void>(done => { release = done; });
    let captured!: () => void;
    const reading = new Promise<void>(done => { captured = done; });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["slide-definitions", "chapter", false, false], { data: draft });
    // A -> B during the independent metadata refresh, B -> A before it ends.
    // The old before/after hash algorithm therefore blessed B metadata under A.
    vi.spyOn(client, "refetchQueries").mockImplementation(async () => {
      live = "B";
      client.setQueryData(["slide-definitions", "chapter", false, false], { data: snapshots.B.definitions });
      await barrier;
      live = "A";
    });
    const transport = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const body = JSON.parse(String(options.body));
        return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: snapshots[live as "A" | "B"].revision, expected: body.expectedRevision }) };
      }
      getCount += 1;
      return { ok: true, status: 200, json: async () => { captured(); return snapshots.A; } };
    });
    vi.stubGlobal("fetch", transport);
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useSlideLayoutSave("chapter"), { wrapper });
    // Release after the metadata read is forced to observe B.
    await waitFor(() => expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toBeDefined());
    await act(async () => { release(); await reading; });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.result.current).toMatchObject({ layout: snapshots.A });
    expect(hook.result.current.getHeldRevision()).toBe("hash-A");
    expect(getCount).toBe(1);
    // A subsequent foreign change makes the coherent A view stale.
    live = "B";
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.result.current.isStale).toBe(true);
    const posted = transport.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(JSON.parse(String(posted[1]!.body)).expectedRevision).toBe("hash-A");
    hook.unmount(); client.clear();
  });
  it("a delayed B response during A->B->A keeps B data with B revision and stale Save gets 409", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    let release!: () => void;
    const barrier = new Promise<void>(done => { release = done; });
    let captured!: () => void;
    const reading = new Promise<void>(done => { captured = done; });
    const viewB = { revision: "hash-B", definitions: [{ id: "b", displayOrder: 1, isEnabled: false, section: "Two" }], sections: [{ id: "Two", order: 0, name: "Two" }] };
    const transport = hook.fetcher.getMockImplementation()!;
    hook.fetcher.mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => {
      // Metadata started at A. This response captured B, then waits for A's restore.
      captured(); await barrier; return viewB;
    } }));
    let refreshing!: Promise<void>;
    act(() => { refreshing = hook.result.current.reload(); });
    await reading;
    expect(hook.result.current.isPending).toBe(true);
    // The setup server is still A/r1 when B's response arrives.
    await act(async () => { release(); await refreshing; });
    expect(hook.result.current.layout).toEqual(viewB);
    expect(hook.result.current.getHeldRevision()).toBe("hash-B");
    hook.fetcher.mockImplementation(transport);
    await act(async () => { await expect(hook.result.current.save(draft)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.result.current.layout).toEqual(viewB);
    expect(hook.result.current.isStale).toBe(true);
    const posted = hook.fetcher.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(JSON.parse(String(posted[1]!.body)).expectedRevision).toBe("hash-B");
    hook.unmount(); hook.client.clear();
  });
  it("section adapter refreshes the paired snapshot before the next Save", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.result.current.getHeldRevision()).toBe("r1");
    hook.ownChange();
    await act(async () => { await hook.result.current.withSectionLayoutWrite(async () => undefined, () => undefined, () => undefined); });
    expect(hook.refetch).toHaveBeenCalledTimes(2);
    expect(hook.result.current.layout?.revision).toBe("own-write");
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
      return { ok: true, status: 200, json: async () => ({ revision, definitions: draft, sections: [{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }] }) };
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
  it("adopts the snapshot revision after a foreign write during metadata refresh", async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    hook.refetch.mockImplementationOnce(async () => { hook.changeElsewhere(); });
    await act(async () => { await hook.result.current.reload(); });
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
