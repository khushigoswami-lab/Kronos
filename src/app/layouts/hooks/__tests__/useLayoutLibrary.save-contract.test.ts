import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiError, LayoutFull, LayoutListEntry } from "../../lib/api-client";
import { getLayout, listLayouts, patchLayout } from "../../lib/api-client";
import { useLayoutLibrary } from "../useLayoutLibrary";

vi.mock("../../lib/api-client", () => ({
  getLayout: vi.fn(),
  listLayouts: vi.fn(),
  patchLayout: vi.fn(),
}));

const t0 = "2026-01-01T00:00:00.000Z";
const document: LayoutFull["document"] = {
  version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "color", value: "#fff" }, elements: [], slots: [],
};
const updatedDoc: LayoutFull["document"] = { ...document, background: { type: "color", value: "#000" } };

const makeLayout = (id: string, doc = document, updatedAt = t0, chapterId = "chapter-1"): LayoutFull => ({
  id, chapterId, name: id, description: null, thumbnailUrl: null, schemaVersion: 1, isArchived: false, createdAt: t0, updatedAt, document: doc,
});

const toEntry = ({ document: _, ...e }: LayoutFull): LayoutListEntry => e;

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  return { promise: new Promise<T>((res) => { resolve = res; }), resolve };
};

async function setupLibrary(layout: LayoutFull) {
  vi.mocked(listLayouts).mockResolvedValue({ layouts: [toEntry(layout)], needsBootstrap: false });
  vi.mocked(getLayout).mockResolvedValue(layout);
  const hook = renderHook(() => useLayoutLibrary("chapter-1", "user:chapter-1:rev-1"));
  await waitFor(() => expect(hook.result.current.status.kind).toBe("ready"));
  await act(async () => { await hook.result.current.ensureLoaded(layout.id); });
  return hook;
}

const captureSaveError = async (call: () => Promise<unknown>) => {
  let err: unknown;
  await act(async () => { try { await call(); } catch (e) { err = e; } });
  return err;
};

describe("useLayoutLibrary saveDocument contract", () => {
  beforeEach(() => {
    vi.mocked(listLayouts).mockReset();
    vi.mocked(getLayout).mockReset();
    vi.mocked(patchLayout).mockReset();
  });

  it("returns exact server saved LayoutFull on success", async () => {
    const initial = makeLayout("layout-1");
    const saved = makeLayout("layout-1", updatedDoc, "2026-01-01T00:05:00.000Z");
    vi.mocked(patchLayout).mockResolvedValue(saved);

    const { result } = await setupLibrary(initial);
    let saveResult: unknown;
    await act(async () => { saveResult = await result.current.saveDocument(initial.id, updatedDoc); });

    expect(saveResult).toEqual(saved);
    expect(result.current.saveStatus).toEqual({ kind: "saved" });
    expect(result.current.getCached(initial.id)).toEqual(saved);
    expect(patchLayout).toHaveBeenCalledWith(
      initial.id, { document: updatedDoc, expectedUpdatedAt: initial.updatedAt }, "chapter-1",
    );
  });

  it("rejects caller and updates saveStatus to error on non-STALE failure", async () => {
    const initial = makeLayout("layout-1");
    const failure: ApiError = { status: 500, code: "OTHER", message: "Save failed" };
    vi.mocked(patchLayout).mockRejectedValue(failure);

    const { result } = await setupLibrary(initial);
    const saveError = await captureSaveError(() => result.current.saveDocument(initial.id, updatedDoc));

    expect(saveError).toEqual(failure);
    expect(result.current.saveStatus).toEqual({ kind: "error", message: "Save failed" });
  });

  it("updates cache and saveStatus to stale and rejects without retry overwrite on STALE 409", async () => {
    const initial = makeLayout("layout-1");
    const currentOnServer = makeLayout("layout-1", { ...document, background: { type: "color", value: "#654" } }, "2026-01-01T00:03:00.000Z");
    const staleError: ApiError = { status: 409, code: "STALE", message: "Stale layout", current: currentOnServer };
    vi.mocked(patchLayout).mockRejectedValue(staleError);

    const { result } = await setupLibrary(initial);
    const saveError = await captureSaveError(() => result.current.saveDocument(initial.id, updatedDoc));

    expect(saveError).toEqual(staleError);
    expect(patchLayout).toHaveBeenCalledTimes(1);
    expect(result.current.saveStatus).toEqual({ kind: "stale", current: currentOnServer });
    expect(result.current.getCached(initial.id)).toEqual(currentOnServer);
  });

  it("rejects with contextChangedError on context change during in-flight save", async () => {
    const l1 = makeLayout("layout-1");
    const l2 = makeLayout("layout-2", document, t0, "chapter-2");
    const saved1 = makeLayout("layout-1", updatedDoc, "2026-01-01T00:05:00.000Z");

    vi.mocked(listLayouts).mockImplementation(async (chapId) => ({
      layouts: [toEntry(chapId === "chapter-2" ? l2 : l1)], needsBootstrap: false,
    }));
    vi.mocked(getLayout).mockImplementation(async (_id, chapId) => (chapId === "chapter-2" ? l2 : l1));

    const patchDeferred = deferred<LayoutFull>();
    vi.mocked(patchLayout).mockReturnValue(patchDeferred.promise);

    const { result, rerender } = renderHook(
      ({ chapterId, actorScope }) => useLayoutLibrary(chapterId, actorScope),
      { initialProps: { chapterId: "chapter-1", actorScope: "actor:chapter-1:rev-1" } },
    );
    await waitFor(() => expect(result.current.status.kind).toBe("ready"));
    await act(async () => { await result.current.ensureLoaded(l1.id); });

    let savePromise!: Promise<unknown>;
    act(() => { savePromise = result.current.saveDocument(l1.id, updatedDoc); });
    savePromise.catch(() => {});

    rerender({ chapterId: "chapter-2", actorScope: "actor:chapter-2:rev-1" });
    await waitFor(() => expect(result.current.status.kind).toBe("ready"));

    await act(async () => { patchDeferred.resolve(saved1); await patchDeferred.promise; });

    let saveError: unknown;
    try { await savePromise; } catch (err) { saveError = err; }

    expect(saveError).toMatchObject({
      name: "AbortError",
      message: "The selected chapter changed while this request was running",
    });
    expect(result.current.getCached(l1.id)).toBeUndefined();
  });
});
