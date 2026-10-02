import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePresentation } from "./usePresentation";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PRESENTATION_ID = "presentation-a";

const presentation = {
  id: PRESENTATION_ID,
  chapterId: CHAPTER_A,
  name: "Chapter A deck",
  description: null,
  isArchived: false,
  createdAt: "2026-10-03T00:00:00.000Z",
  updatedAt: "2026-10-03T00:00:00.000Z",
  slides: [],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

afterEach(() => vi.unstubAllGlobals());

describe("usePresentation", () => {
  it("sends the selected chapter context on every presentation request", async () => {
    const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
      if (input === `/api/presentations?chapterId=${CHAPTER_A}` && !init) {
        return Response.json({ presentations: [presentation] });
      }
      if (input === `/api/presentations/${PRESENTATION_ID}?chapterId=${CHAPTER_A}`) {
        if (init?.method === "PATCH") return Response.json({ presentation });
        if (init?.method === "DELETE") return Response.json({ presentation });
        return Response.json({ presentation });
      }
      throw new Error(`Unexpected request ${input}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => usePresentation(CHAPTER_A));

    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
        `/api/presentations?chapterId=${CHAPTER_A}`,
      ),
    );
    await act(async () => {
      await result.current.selectPresentation(PRESENTATION_ID);
    });
    await act(async () => {
      await result.current.savePresentation();
    });
    await act(async () => {
      await result.current.deletePresentation(PRESENTATION_ID);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/presentations/${PRESENTATION_ID}?chapterId=${CHAPTER_A}`,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/presentations/${PRESENTATION_ID}?chapterId=${CHAPTER_A}`,
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/presentations/${PRESENTATION_ID}?chapterId=${CHAPTER_A}`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("cancels a late prior-chapter list before it can replace the current library", async () => {
    const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const pendingA = deferred<Response>();
    const fetchMock = vi.fn((input: string) => {
      if (input === `/api/presentations?chapterId=${CHAPTER_A}`) {
        return pendingA.promise;
      }
      if (input === `/api/presentations?chapterId=${chapterB}`) {
        return Promise.resolve(Response.json({ presentations: [] }));
      }
      throw new Error(`Unexpected request ${input}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ chapterId }) => usePresentation(chapterId),
      { initialProps: { chapterId: CHAPTER_A } },
    );

    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
        `/api/presentations?chapterId=${CHAPTER_A}`,
      ),
    );
    rerender({ chapterId: chapterB });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      pendingA.resolve(Response.json({ presentations: [presentation] }));
    });

    expect(result.current.presentations).toEqual([]);
    expect(result.current.activePresentation).toBeNull();
  });
});
