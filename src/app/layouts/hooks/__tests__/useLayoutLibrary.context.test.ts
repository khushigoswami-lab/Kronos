import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listLayouts } from "../../lib/api-client";
import { useLayoutLibrary } from "../useLayoutLibrary";

vi.mock("../../lib/api-client", async () => ({
  createLayout: vi.fn(),
  deleteLayout: vi.fn(),
  getLayout: vi.fn(),
  listLayouts: vi.fn(),
  patchLayout: vi.fn(),
}));

type ListResult = Awaited<ReturnType<typeof listLayouts>>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function listFor(chapterId: string, id: string): ListResult {
  return {
    layouts: [{
      id,
      chapterId,
      name: id,
      description: null,
      thumbnailUrl: null,
      schemaVersion: 1,
      isArchived: false,
      createdAt: "2026-10-03T00:00:00.000Z",
      updatedAt: "2026-10-03T00:00:00.000Z",
    }],
    needsBootstrap: false,
  };
}

describe("useLayoutLibrary actor cache scope", () => {
  beforeEach(() => vi.mocked(listLayouts).mockReset());
  afterEach(() => vi.restoreAllMocks());

  it("labels ready layouts with the scope that loaded them across A-B-A", async () => {
    const a = deferred<ListResult>();
    const b = deferred<ListResult>();
    const refreshedA = deferred<ListResult>();
    vi.mocked(listLayouts)
      .mockReturnValueOnce(a.promise)
      .mockReturnValueOnce(b.promise)
      .mockReturnValueOnce(refreshedA.promise);

    const { result, rerender } = renderHook(
      ({ chapterId, actorScope }) => useLayoutLibrary(chapterId, actorScope),
      { initialProps: { chapterId: "chapter-a", actorScope: "actor:chapter-a:revision-1" } },
    );

    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(1));
    await act(async () => {
      a.resolve(listFor("chapter-a", "layout-a"));
      await a.promise;
    });
    await waitFor(() => expect(result.current.loadedScope).toBe("actor:chapter-a:revision-1"));

    rerender({ chapterId: "chapter-b", actorScope: "actor:chapter-b:revision-1" });
    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(2));
    expect(result.current.loadedScope).not.toBe("actor:chapter-b:revision-1");

    await act(async () => {
      b.resolve(listFor("chapter-b", "layout-b"));
      await b.promise;
    });
    await waitFor(() => expect(result.current.loadedScope).toBe("actor:chapter-b:revision-1"));

    rerender({ chapterId: "chapter-a", actorScope: "actor:chapter-a:revision-1" });
    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(3));
    expect(result.current.loadedScope).not.toBe("actor:chapter-a:revision-1");

    await act(async () => {
      refreshedA.resolve(listFor("chapter-a", "layout-a-refreshed"));
      await refreshedA.promise;
    });
    await waitFor(() => expect(result.current.loadedScope).toBe("actor:chapter-a:revision-1"));
  });

  it("does not let a delayed old A response overwrite A after A-B-A and a permission revision change", async () => {
    const oldA = deferred<ListResult>();
    const b = deferred<ListResult>();
    const refreshedA = deferred<ListResult>();
    vi.mocked(listLayouts)
      .mockReturnValueOnce(oldA.promise)
      .mockReturnValueOnce(b.promise)
      .mockReturnValueOnce(refreshedA.promise);

    const { result, rerender } = renderHook(
      ({ chapterId, actorScope }) => useLayoutLibrary(chapterId, actorScope),
      { initialProps: { chapterId: "chapter-a", actorScope: "actor:chapter-a:revision-1" } },
    );

    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(1));
    rerender({ chapterId: "chapter-b", actorScope: "actor:chapter-b:revision-1" });
    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(2));
    rerender({ chapterId: "chapter-a", actorScope: "actor:chapter-a:revision-2" });
    await waitFor(() => expect(listLayouts).toHaveBeenCalledTimes(3));

    await act(async () => {
      refreshedA.resolve(listFor("chapter-a", "fresh-a"));
      await refreshedA.promise;
    });
    await waitFor(() => expect(result.current.layouts.map((layout) => layout.id)).toEqual(["fresh-a"]));

    await act(async () => {
      oldA.resolve(listFor("chapter-a", "stale-a"));
      b.resolve(listFor("chapter-b", "stale-b"));
      await Promise.all([oldA.promise, b.promise]);
    });

    expect(result.current.layouts.map((layout) => layout.id)).toEqual(["fresh-a"]);
    expect(listLayouts).toHaveBeenNthCalledWith(1, "chapter-a", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(listLayouts).toHaveBeenNthCalledWith(2, "chapter-b", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(listLayouts).toHaveBeenNthCalledWith(3, "chapter-a", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });
});
