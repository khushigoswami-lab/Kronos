import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRoleDefinitions, useUpdateRole, useUpdateSlideMappings } from "../useRoleDefinitions";
const state = vi.hoisted(() => ({ actor: "actor-a" as string | null, revision: "revision-a" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: state.actor ? { user: { id: state.actor, permissionRevision: state.revision } } : null, status: state.actor ? "authenticated" : "unauthenticated" }) }));
function wrapper(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) { return function Provider({ children }: { children: ReactNode }) { return <QueryClientProvider client={client}>{children}</QueryClientProvider>; }; }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : data), { status });
beforeEach(() => { state.actor = "actor-a"; state.revision = "revision-a"; }); afterEach(() => vi.unstubAllGlobals());
describe("individual role transport preserves atomic edits and private scope", () => {
  it("a changed permission revision for the same actor refetches and hides denied cached role data", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: "private-before-revoke" }])).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useRoleDefinitions("chapter-a"), { wrapper: wrapper() }); await waitFor(() => expect(result.current.data?.data[0].id).toBe("private-before-revoke"));
    state.revision = "revision-revoked"; rerender(); await waitFor(() => expect(result.current.isError).toBe(true)); expect(fetch).toHaveBeenCalledTimes(2); expect(result.current.data).toBeUndefined();
  });
  it("does not read while signed out", () => { state.actor = null; const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); renderHook(() => useRoleDefinitions("chapter-a"), { wrapper: wrapper() }); expect(fetch).not.toHaveBeenCalled(); });
  it("passes query abort signal/no-store and separates actors within one chapter", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: "private-a" }])).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useRoleDefinitions("chapter-a"), { wrapper: wrapper() }); await waitFor(() => expect(result.current.data?.data[0].id).toBe("private-a"));
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal: expect.any(AbortSignal), cache: "no-store" })); state.actor = "actor-b"; rerender(); await waitFor(() => expect(result.current.isError).toBe(true)); expect(result.current.data).toBeUndefined(); expect(result.current.error).toMatchObject({ status: 403 });
  });
  it("sends metadata plus mappings/revision in one request and retains named conflicts", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ error: "Owned by President", details: { ownerName: "President" } }, 409)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useUpdateRole("chapter-a"), { wrapper: wrapper() });
    const data = { roleId: "role", name: "Presenter", expectedMappingRevision: 4, mappings: [{ slideId: "slide", templateKey: "presenter_card", displayMode: "COMPANY_ONLY" as const, displayOrder: 0 }] };
    await act(async () => { await expect(result.current.mutateAsync(data)).rejects.toMatchObject({ status: 409, body: { details: { ownerName: "President" } } }); });
    expect(fetch).toHaveBeenCalledTimes(1); expect(fetch).toHaveBeenCalledWith("/api/chapters/chapter-a/role-definitions/role", expect.objectContaining({ body: JSON.stringify({ name: data.name, expectedMappingRevision: 4, mappings: data.mappings }), signal: expect.any(AbortSignal), cache: "no-store" }));
  });
  it("mapping-only transport preserves nullable override and expected revision", async () => {
    const fetch = vi.fn().mockResolvedValue(response([])); vi.stubGlobal("fetch", fetch); const { result } = renderHook(() => useUpdateSlideMappings("chapter-a"), { wrapper: wrapper() });
    const mappings = [{ slideId: "slide", templateKey: null, displayMode: "COMPANY_ONLY" as const, displayOrder: 3 }]; await act(async () => { await result.current.mutateAsync({ roleId: "role", expectedMappingRevision: 2, mappings }); });
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ body: JSON.stringify({ mappings, expectedMappingRevision: 2 }) }));
  });
  it("invalidates Slide Manager health after a successful mapping update", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); client.setQueryData(["ppt", "slide-health", "chapter-a"], []);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([]))); const { result } = renderHook(() => useUpdateSlideMappings("chapter-a"), { wrapper: wrapper(client) });
    await act(async () => { await result.current.mutateAsync({ roleId: "role", mappings: [] }); });
    expect(client.getQueryState(["ppt", "slide-health", "chapter-a"])?.isInvalidated).toBe(true);
  });
  it("chapter switch aborts the pending write and rejects its late result", async () => {
    let release: ((response: Response) => void) | undefined; let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_url, options) => { signal = options.signal; return new Promise<Response>((resolve) => { release = resolve; }); }));
    const { result, rerender } = renderHook(({ chapter }) => useUpdateRole(chapter), { initialProps: { chapter: "chapter-a" }, wrapper: wrapper() }); let pending: Promise<unknown> | undefined;
    await act(async () => { pending = result.current.mutateAsync({ roleId: "role", name: "Pending" }).catch((error) => error); }); rerender({ chapter: "chapter-b" }); expect(signal?.aborted).toBe(true); release?.(response({ id: "old-role" })); expect(await pending).toMatchObject({ name: "AbortError" });
  });
});
