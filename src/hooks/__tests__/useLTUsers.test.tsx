import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLTUsers } from "../useLTUsers";

const state = vi.hoisted(() => ({ actor: "actor-a" as string | null, revision: "revision-a" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: state.actor ? { user: { id: state.actor, permissionRevision: state.revision } } : null, status: state.actor ? "authenticated" : "unauthenticated" }) }));
function wrapper() { const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); return function Provider({ children }: { children: ReactNode }) { return <QueryClientProvider client={client}>{children}</QueryClientProvider>; }; }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : data), { status });
beforeEach(() => { state.actor = "actor-a"; state.revision = "revision-a"; }); afterEach(() => vi.unstubAllGlobals());
describe("LT user transport", () => {
  it("separates actor revisions, hides denied cached users, and sends no-store with an abort signal", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: "private-a" }])).mockResolvedValueOnce(response({ error: "Forbidden" }, 403)); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(() => useLTUsers("chapter-a"), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.data[0].id).toBe("private-a"));
    expect(fetch).toHaveBeenCalledWith("/api/chapters/chapter-a/lt-users", expect.objectContaining({ signal: expect.any(AbortSignal), cache: "no-store" }));
    state.revision = "revoked"; rerender(); await waitFor(() => expect(result.current.isError).toBe(true)); expect(result.current.data).toBeUndefined();
  });
  it("does not fetch while signed out", () => { state.actor = null; const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); renderHook(() => useLTUsers("chapter-a"), { wrapper: wrapper() }); expect(fetch).not.toHaveBeenCalled(); });
});
