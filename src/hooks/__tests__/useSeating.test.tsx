import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runSeatingMutation, useApplyPrevious, useCurrentDraft, useDeleteDraft, usePublishDraft, useRandomize, useRefreshSeating, useRestoreOrder, useSaveDraft, useSeatingMembers, useSeatingRefreshRequired } from "../useSeating";
import type { SeatingOrder } from "@/types/seating";

const order: SeatingOrder = { id: "draft", chapterId: "chapter", status: "DRAFT", monthLabel: "October", publishedAt: null, updatedAt: "2026-10-02T10:00:00.000Z", assignments: [{ seatNumber: 7, assignmentType: "PERSON_LOCKED", member: { id: "member", firstName: "Alice", lastName: "Zed" }, role: null, isVisitorAnchor: false }] };
function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { client, Wrapper: ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider> };
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("seating mutation API contracts", () => {
  it("guards resetting the draft with its current version", async () => {
    let request: { method?: string; body: unknown } | undefined;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      request = { method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : null };
      return new Response(null, { status: 204 });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useDeleteDraft("chapter"), { wrapper: Wrapper });
    await act(async () => { await result.current.mutateAsync({ orderId: "draft", expectedUpdatedAt: order.updatedAt }); });
    expect(request).toEqual({ method: "DELETE", body: { expectedUpdatedAt: order.updatedAt } });
  });
  it.each([200, 409])("blocks later writes after HTTP %s followed by a failed refresh until retry succeeds", async (status) => {
    let failRead = false;
    let failWrite = status === 409;
    let writes = 0;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        writes++;
        return failWrite ? Response.json({ error: "The draft changed." }, { status: 409 }) : Response.json({ data: order });
      }
      return failRead ? Response.json({ error: "Database read unavailable." }, { status: 503 }) : Response.json({ draft: order, published: null });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => ({ draft: useCurrentDraft("chapter"), save: useSaveDraft("chapter"), refresh: useRefreshSeating("chapter"), refreshRequired: useSeatingRefreshRequired("chapter") }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.draft.data?.id).toBe("draft"));
    failRead = true;
    let failure: Error | undefined;
    await act(async () => {
      try { await result.current.save.mutateAsync({ orderId: "draft", assignments: order.assignments, expectedUpdatedAt: order.updatedAt }); }
      catch (error) { failure = error as Error; }
    });
    expect(failure?.message).toMatch(/refresh.*failed|failed.*refresh/i);
    expect(failure?.message).not.toMatch(/has been refreshed/i);
    await waitFor(() => expect(result.current.refreshRequired).toBe(true));
    await act(async () => {
      await expect(result.current.save.mutateAsync({ orderId: "draft", assignments: order.assignments, expectedUpdatedAt: order.updatedAt })).rejects.toThrow(/refresh/i);
    });
    expect(writes).toBe(1);
    failRead = false;
    failWrite = false;
    await act(async () => { await result.current.refresh.mutateAsync(); });
    await waitFor(() => expect(result.current.refreshRequired).toBe(false));
    await act(async () => { await result.current.save.mutateAsync({ orderId: "draft", assignments: order.assignments, expectedUpdatedAt: order.updatedAt }); });
    expect(writes).toBe(2);
  });
  it("serializes member IDs, includes the version and unwraps the saved order", async () => {
    const requests: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init?.body)) });
      return Response.json({ data: order });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSaveDraft("chapter"), { wrapper: Wrapper });
    let saved: SeatingOrder | undefined;
    await act(async () => { saved = await result.current.mutateAsync({ orderId: "draft", assignments: order.assignments, expectedUpdatedAt: order.updatedAt }); });
    expect(requests[0].body).toEqual({ expectedUpdatedAt: "2026-10-02T10:00:00.000Z", assignments: [{ seatNumber: 7, assignmentType: "PERSON_LOCKED", memberId: "member", roleDefinitionId: null, isVisitorAnchor: false }] });
    expect(saved?.id).toBe("draft");
  });
  it.each(["publish", "randomize"] as const)("sends the expected draft version to %s", async (action) => {
    const requests: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      requests.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return Response.json({ data: order });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => ({ publish: usePublishDraft("chapter"), randomize: useRandomize("chapter") }), { wrapper: Wrapper });
    await act(async () => { await result.current[action].mutateAsync({ orderId: "draft", expectedUpdatedAt: order.updatedAt }); });
    expect(requests[0].url).toContain(`/${action}`);
    expect(requests[0].body).toEqual(action === "randomize" ? { expectedUpdatedAt: order.updatedAt, preserveLocked: true } : { expectedUpdatedAt: order.updatedAt });
  });
  it("keeps the mutation pending until the new draft has been fetched", async () => {
    let releaseRefresh!: () => void;
    let reads = 0;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return Response.json({ data: order });
      reads++;
      if (reads > 1) await new Promise<void>((resolve) => { releaseRefresh = resolve; });
      return Response.json({ draft: order, published: null });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => ({ draft: useCurrentDraft("chapter"), save: useSaveDraft("chapter") }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.draft.data?.id).toBe("draft"));
    let finished = false;
    act(() => { void result.current.save.mutateAsync({ orderId: "draft", assignments: order.assignments, expectedUpdatedAt: order.updatedAt }).then(() => { finished = true; }); });
    await waitFor(() => expect(reads).toBe(2));
    expect(finished).toBe(false);
    expect(result.current.save.isPending).toBe(true);
    await act(async () => { releaseRefresh(); });
    await waitFor(() => expect(finished).toBe(true));
  });
  it("blocks overlapping chapter mutations before sending a second request", async () => {
    const { client } = wrapper();
    let release!: () => void;
    const first = runSeatingMutation(client, "chapter", () => new Promise<void>((resolve) => { release = resolve; }));
    let secondSent = false;
    await expect(runSeatingMutation(client, "chapter", async () => { secondSent = true; })).rejects.toThrow(/in progress/i);
    expect(secondSent).toBe(false);
    release();
    await first;
  });
  it("preserves conflict error details after refreshing the draft", async () => {
    const { client } = wrapper();
    const conflict = Object.assign(new Error("The draft changed."), { status: 409, preview: { unresolved: 2 } });
    await expect(runSeatingMutation(client, "chapter", async () => { throw conflict; })).rejects.toBe(conflict);
    expect(conflict.message).toMatch(/refreshed.*retry/i);
    expect(conflict.preview.unresolved).toBe(2);
  });
  it.each(["previous", "historical"] as const)("guards %s replacement with the current version", async (action) => {
    let requestBody: unknown;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body));
      return Response.json({ data: order });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => ({ previous: useApplyPrevious("chapter"), historical: useRestoreOrder("chapter") }), { wrapper: Wrapper });
    await act(async () => {
      if (action === "previous") await result.current.previous.mutateAsync({ expectedUpdatedAt: order.updatedAt });
      else await result.current.historical.mutateAsync({ orderId: "published", expectedUpdatedAt: order.updatedAt });
    });
    expect(requestBody).toEqual({ expectedUpdatedAt: order.updatedAt });
  });
});

describe("seating member roster", () => {
  it("excludes legacy placeholder records and nonmember labels from the picker", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: [
      { id: "a", firstName: "Alice", lastName: "Zed", email: "alice@example.com" },
      { id: "placeholder", firstName: "Alice", lastName: "Zed", email: "legacy@seating.placeholder" },
      { id: "visitor", firstName: " Visitor ", lastName: "", email: "visitor@example.com" },
      { id: "vacant", firstName: "Vacant", lastName: "Category", email: "vacant@example.com" },
    ], pagination: { page: 1, limit: 200, total: 4, totalPages: 1 } }));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSeatingMembers("chapter"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.map((member) => member.id)).toEqual(["a"]));
  });
  it("fetches every active roster page and sorts by displayed full name", async () => {
    const requestedPages: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      expect(params.get("status")).toBe("ACTIVE");
      const page = params.get("page")!;
      requestedPages.push(page);
      return Response.json({ data: page === "1" ? [{ id: "b", firstName: "Bob", lastName: "Able" }] : [{ id: "a", firstName: "Alice", lastName: "Zed" }], pagination: { page: Number(page), limit: 1, total: 2, totalPages: 2 } });
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSeatingMembers("chapter"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.map((member) => member.id)).toEqual(["a", "b"]));
    expect(requestedPages).toEqual(["1", "2"]);
  });
});
