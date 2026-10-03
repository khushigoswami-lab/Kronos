import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesignations, useSaveDesignations } from "../useDesignations";
const state = vi.hoisted(() => ({ actor: "actor-a" as string | null, revision: "revision-a" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: state.actor ? { user: { id: state.actor, permissionRevision: state.revision } } : null, status: state.actor ? "authenticated" : "unauthenticated" }) }));
function wrapper() { const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); return function Provider({ children }: { children: ReactNode }) { return <QueryClientProvider client={client}>{children}</QueryClientProvider>; }; }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : data), { status });
beforeEach(() => { state.actor = "actor-a"; state.revision = "revision-a"; vi.unstubAllGlobals(); });
describe("designation actor and exact row transport", () => {
  it("reads authoritative exact IDs after a summary-only successful write before resolving Save", async () => {
    const rows = [{ id: "new-persisted-id", memberId: "member-a", roleDefinitionId: "role-a", title: "First", isPrimary: false, order: 8 }];
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ success: true, count: 1 }), { status: 200 })).mockResolvedValueOnce(response(rows)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useSaveDesignations("chapter-a"), { wrapper: wrapper() }); let saved: unknown;
    await act(async () => { saved = await result.current.mutateAsync({ chapterId: "chapter-a", assignments: [{ ...rows[0], id: undefined }] }); });
    expect(fetch).toHaveBeenCalledTimes(2); expect(fetch.mock.calls[1][1]).toMatchObject({ cache: "no-store", signal: expect.any(AbortSignal) }); expect(saved).toMatchObject({ data: rows });
  });
  it("marks a successful write whose identity refresh is denied so another id-less save can be blocked", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 })).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useSaveDesignations("chapter-a"), { wrapper: wrapper() }); let error: unknown;
    await act(async () => { error = await result.current.mutateAsync({ chapterId: "chapter-a", assignments: [] }).catch((failure) => failure); });
    expect(error).toMatchObject({ writeApplied: true }); expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("refetches on a same-actor permission revision change and hides revoked cached rows", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: "private" }])).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useDesignations("chapter-a"), { wrapper: wrapper() }); await waitFor(() => expect(result.current.data?.data[0].id).toBe("private")); state.revision = "revoked"; rerender();
    await waitFor(() => expect(result.current.isError).toBe(true)); expect(result.current.data).toBeUndefined(); expect(fetch.mock.calls[0][1]).toMatchObject({ cache: "no-store", signal: expect.any(AbortSignal) });
  });
  it("does not fetch while signed out", () => { state.actor = null; const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); renderHook(() => useDesignations("chapter-a"), { wrapper: wrapper() }); expect(fetch).not.toHaveBeenCalled(); });
  it("aborts and rejects a late save after actor change while preserving exact IDs and subroles", async () => {
    let release: ((value: Response) => void) | undefined; let signal: AbortSignal | undefined;
    const fetch = vi.fn().mockImplementation((_url, options) => { signal = options.signal; return new Promise<Response>((resolve) => { release = resolve; }); }); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useSaveDesignations(), { wrapper: wrapper() }); const assignments = [{ id: "row-a", memberId: "member-a", roleDefinitionId: "role-a", title: "First", isPrimary: true, order: 8 }, { id: "row-b", memberId: "member-a", roleDefinitionId: "role-a", title: "Second", isPrimary: false, order: 9 }]; let pending: Promise<unknown> | undefined;
    await act(async () => { pending = result.current.mutateAsync({ chapterId: "chapter-a", assignments }).catch((error) => error); }); expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ assignments }); state.actor = "actor-b"; rerender(); expect(signal?.aborted).toBe(true); release?.(response([])); expect(await pending).toMatchObject({ name: "AbortError" });
  });
});