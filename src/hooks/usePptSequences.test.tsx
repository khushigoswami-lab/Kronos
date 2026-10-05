import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePptSequences } from "./usePptSequences";

const sequence = (id: string, name: string, isDefault: boolean) => ({
  id,
  name,
  deckType: "DEFAULT_MEETING_SEQUENCE",
  isDefault,
  orderedSlideDefinitionIds: ["a", "b", "c"],
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => vi.restoreAllMocks());

describe("usePptSequences", () => {
  it("loads the chapter's saved decks and exposes the default one", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ data: [sequence("s1", "Weekly", true), sequence("s2", "Short", false)] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const { result } = renderHook(() => usePptSequences("chapter-7"), { wrapper });

    await waitFor(() => expect(result.current.sequences).toHaveLength(2));
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/chapters/chapter-7/ppt-sequences");
    expect(result.current.defaultSequence?.id).toBe("s1");
  });

  it("has no default when no deck is marked default", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: [sequence("s2", "Short", false)] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { result } = renderHook(() => usePptSequences("chapter-7"), { wrapper });

    await waitFor(() => expect(result.current.sequences).toHaveLength(1));
    expect(result.current.defaultSequence).toBeNull();
  });

  it("does not fetch without a chapter", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { result } = renderHook(() => usePptSequences(null), { wrapper });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.sequences).toEqual([]);
    expect(result.current.defaultSequence).toBeNull();
  });
});
