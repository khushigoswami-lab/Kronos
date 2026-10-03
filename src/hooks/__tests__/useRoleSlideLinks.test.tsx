import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRoleSlideLinks } from "../useRoleSlideLinks";
function wrapper() { const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); return function Provider({ children }: { children: ReactNode }) { return <QueryClientProvider client={client}>{children}</QueryClientProvider>; }; }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : data), { status });
afterEach(() => vi.unstubAllGlobals());
describe("actor/chapter scoped bulk role slide transport", () => {
  it("a same-actor permission revision change hides old preview data and aborts its pending review", async () => {
    let signal: AbortSignal | undefined; let release: ((response: Response) => void) | undefined;
    const fetch = vi.fn().mockResolvedValueOnce(response({ roles: [], previewToken: "private-before-revoke" })).mockImplementationOnce((_url, options) => { signal = options.signal; return new Promise<Response>((resolve) => { release = resolve; }); }).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ revision }) => useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a", permissionRevision: revision }), { initialProps: { revision: "before" }, wrapper: wrapper() }); await waitFor(() => expect(result.current.preview.data?.previewToken).toBe("private-before-revoke"));
    let pending: Promise<unknown> | undefined; await act(async () => { pending = result.current.review.mutateAsync({ intent: "manual", roleIds: [] }).catch((error) => error); }); rerender({ revision: "revoked" });
    await waitFor(() => expect(result.current.preview.isError).toBe(true)); expect(result.current.preview.data).toBeUndefined(); expect(signal?.aborted).toBe(true); release?.(response({ roles: [], previewToken: "late-private" })); expect(await pending).toMatchObject({ name: "AbortError" });
  });
  it.each([{ actorUserId: null, chapterId: "chapter-a" }, { actorUserId: "actor-a", chapterId: null }, { actorUserId: "actor-a", chapterId: "chapter-a", enabled: false }])("does not query without the explicit active scope", (scope) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); renderHook(() => useRoleSlideLinks(scope), { wrapper: wrapper() }); expect(fetch).not.toHaveBeenCalled();
  });
  it("distinguishes all active roles from an explicit empty selection and passes no-store/abort signal", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ roles: [] })); vi.stubGlobal("fetch", fetch);
    const { rerender } = renderHook(({ roleIds }: { roleIds?: string[] }) => useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a", roleIds }), { initialProps: {}, wrapper: wrapper() });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1)); expect(fetch).toHaveBeenLastCalledWith("/api/chapters/chapter-a/role-definitions/slide-link-suggestions/preview", expect.objectContaining({ method: "POST", body: JSON.stringify({ intent: "manual" }), cache: "no-store", signal: expect.any(AbortSignal) }));
    rerender({ roleIds: [] }); await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2)); expect(JSON.parse(fetch.mock.calls[1][1].body).roleIds).toEqual([]);
  });
  it("aborts a prior chapter/actor response and never displays its private data in the new scope", async () => {
    let signal: AbortSignal | undefined; let release: ((value: Response) => void) | undefined;
    const fetch = vi.fn().mockImplementationOnce((_url, options) => { signal = options.signal; return new Promise<Response>((resolve) => { release = resolve; }); }).mockResolvedValueOnce(response({ roles: [], previewToken: "new-owned" })); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ actor, chapter }) => useRoleSlideLinks({ actorUserId: actor, chapterId: chapter }), { initialProps: { actor: "actor-a", chapter: "chapter-a" }, wrapper: wrapper() });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1)); rerender({ actor: "actor-b", chapter: "chapter-b" }); await waitFor(() => expect(result.current.preview.data?.previewToken).toBe("new-owned")); expect(signal?.aborted).toBe(true);
    release?.(response({ roles: [], previewToken: "old-private" })); await new Promise((resolve) => setTimeout(resolve, 0)); expect(result.current.preview.data?.previewToken).toBe("new-owned");
  });
  it("surfaces a live denial instead of data cached for another actor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "Forbidden" }, 403))); const { result } = renderHook(() => useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "revoked" }), { wrapper: wrapper() }); await waitFor(() => expect(result.current.preview.isError).toBe(true)); expect(result.current.preview.data).toBeUndefined(); expect(result.current.preview.error?.message).toBe("Forbidden");
  });
  it("closing the dialog aborts both an in-flight read and a reviewed mutation", async () => {
    const signals: AbortSignal[] = []; const releases: ((response: Response) => void)[] = [];
    const fetch = vi.fn().mockImplementation((_url, options) => { signals.push(options.signal); return new Promise<Response>((resolve) => releases.push(resolve)); }); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ enabled }) => useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a", enabled }), { initialProps: { enabled: true }, wrapper: wrapper() });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1)); let pending: Promise<unknown> | undefined;
    await act(async () => { pending = result.current.review.mutateAsync({ intent: "manual", roleIds: [] }).catch((error) => error); }); await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    rerender({ enabled: false }); await waitFor(() => expect(signals.every((signal) => signal.aborted)).toBe(true)); releases.forEach((release) => release(response({ roles: [] }))); await pending;
  });
  it("passes complete review/undo requests and keeps structured owner conflicts", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({ roles: [] })).mockResolvedValueOnce(response({ error: "Owned by President", details: { ownerName: "President" } }, 409)).mockResolvedValueOnce(response({ receiptId: "undo-receipt" })); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }), { wrapper: wrapper() }); await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await act(async () => { await expect(result.current.review.mutateAsync({ intent: "manual", roleIds: [], draftOperations: [] })).rejects.toMatchObject({ status: 409, details: { ownerName: "President" } }); });
    await act(async () => { await result.current.undo.mutateAsync({ receiptId: "receipt", idempotencyKey: "key" }); }); expect(fetch).toHaveBeenLastCalledWith("/api/chapters/chapter-a/role-definitions/slide-link-suggestions/receipt/undo", expect.objectContaining({ body: JSON.stringify({ idempotencyKey: "key" }) }));
  });
});
