import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useInitializeRoleDefaults, usePublishRoleDefaults, useRoleDefaults } from "../useRoleDefaults";
import type { PublishRoleDefaultsInput } from "@/lib/roles/default-version-contract";

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function TestQueryProvider({ children }: { children: ReactNode }) { return <QueryClientProvider client={client}>{children}</QueryClientProvider>; };
}

afterEach(() => vi.unstubAllGlobals());
describe("role-defaults actor-scoped query", () => {
  it("does not fetch before an authenticated actor exists", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    renderHook(() => useRoleDefaults(null), { wrapper: wrapper() });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("shows the latest actor result and cancels the previous actor request", async () => {
    let oldSignal: AbortSignal | undefined;
    let releaseOld: ((response: Response) => void) | undefined;
    const fetch = vi.fn()
      .mockImplementationOnce((_url, options) => { oldSignal = options.signal; return new Promise<Response>((resolve) => { releaseOld = resolve; }); })
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { versionId: "actor-b-version" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ actor }) => useRoleDefaults(actor), { initialProps: { actor: "actor-a" }, wrapper: wrapper() });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    rerender({ actor: "actor-b" });
    await waitFor(() => expect(result.current.data?.versionId).toBe("actor-b-version"));
    expect(oldSignal?.aborted).toBe(true);
    releaseOld?.(new Response(JSON.stringify({ data: { versionId: "actor-a-private-version" } }), { status: 200 }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.data?.versionId).toBe("actor-b-version");
    expect(fetch).toHaveBeenLastCalledWith("/api/admin/role-defaults", expect.objectContaining({ cache: "no-store" }));
  });
  it("reports live denial instead of showing cached data from another actor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })));
    const { result } = renderHook(() => useRoleDefaults("revoked-actor"), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("Forbidden");
    expect(result.current.data).toBeUndefined();
  });
});

describe("role-default publication mutation", () => {
  const input: PublishRoleDefaultsInput = { baseVersionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sourceManifestHash: "a".repeat(64), templates: [], blueprints: [] };
  it("does not issue a publication without an actor", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => usePublishRoleDefaults(null), { wrapper: wrapper() });
    await act(async () => { await expect(result.current.mutateAsync(input)).rejects.toThrow("Sign in"); });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses the version endpoint and returns a stale publication error for the editor to retain its draft", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Defaults changed. Review the latest version before publishing." }), { status: 409 }));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => usePublishRoleDefaults("actor-a"), { wrapper: wrapper() });
    await act(async () => { await expect(result.current.mutateAsync(input)).rejects.toThrow("Defaults changed"); });
    expect(fetch).toHaveBeenCalledWith("/api/admin/role-defaults/versions", expect.objectContaining({ method: "POST", body: JSON.stringify(input) }));
    expect(result.current.data).toBeUndefined();
  });
});

describe("SETUP-HOOK role-default first-time setup mutation", () => {
  const created = { versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, sourceKind: "CATALOG_STANDARD", templates: [], blueprints: [] };
  const key = ["role-defaults", "global", "actor-a"];
  function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return { client, invalidate, wrapper };
  }
  it("SETUP-HOOK does not call the server without an actor", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { wrapper } = setup();
    const { result } = renderHook(() => useInitializeRoleDefaults(null), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Sign in"); });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("SETUP-HOOK posts the fixed catalog source to the initial-setup endpoint and writes the version into the actor cache", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: created }), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync()).resolves.toEqual(created); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/admin/role-defaults/initial-setup", expect.objectContaining({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "role-catalog" }), cache: "no-store",
    }));
    expect(client.getQueryData(key)).toEqual(created);
    expect(client.getQueryData(["role-defaults", "global", "actor-b"])).toBeUndefined();
  });
  it("SETUP-HOOK returns the server message on a refusal, writes nothing and asks for a fresh read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Role defaults are already configured." }), { status: 409 })));
    const { client, invalidate, wrapper } = setup();
    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Role defaults are already configured."); });
    expect(client.getQueryData(key)).toBeUndefined();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key });
  });
  it("SETUP-HOOK refuses a success reply that carries no version", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: null }), { status: 201 })));
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Setup did not return a version"); });
    expect(client.getQueryData(key)).toBeUndefined();
  });
});
