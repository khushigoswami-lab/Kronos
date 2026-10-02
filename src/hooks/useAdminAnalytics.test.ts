import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAdminAnalytics } from "./useAdminAnalytics";

const analytics = {
  filters: {
    chapterStatus: "ACTIVE" as const,
    userStatus: "ACTIVE" as const,
    userRole: "CHAPTER_ADMIN" as const,
  },
  chapters: { total: 201, active: 201, inactive: 0, members: 402 },
  users: {
    total: 201,
    active: 201,
    inactive: 0,
    pending: 0,
    superAdmins: 0,
    chapterAdmins: 201,
  },
};

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function QueryClientWrapper({ children }: PropsWithChildren) {
    return createElement(QueryClientProvider, { client }, children);
  }
  return QueryClientWrapper;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useAdminAnalytics", () => {
  it("requests one aggregate with explicit filters instead of paged chapter and user lists", async () => {
    const requested: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      requested.push(String(input));
      return Response.json({ data: analytics });
    });

    const { result } = renderHook(
      () =>
        useAdminAnalytics({
          chapterStatus: "ACTIVE",
          userStatus: "ACTIVE",
          userRole: "CHAPTER_ADMIN",
        }),
      { wrapper: wrapper() },
    );

    await waitFor(() => expect(result.current.data).toEqual(analytics));
    expect(requested).toEqual([
      "/api/admin/analytics?chapterStatus=ACTIVE&userStatus=ACTIVE&userRole=CHAPTER_ADMIN",
    ]);
  });

  it("keeps a failed aggregate distinct from a zero-value result", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ error: "Analytics temporarily unavailable" }), { status: 503 }),
    );

    const { result } = renderHook(() => useAdminAnalytics(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toMatchObject({ message: "Analytics temporarily unavailable" });
  });
});
