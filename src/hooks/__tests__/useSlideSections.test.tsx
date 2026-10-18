import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSlideSections } from "../useSlideSections";
import { STALE_LAYOUT_MESSAGE, useSlideLayoutSave } from "../useSlideLayoutSave";

const feedback = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: feedback }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
const operations = ["add", "rename", "reorder", "delete"] as const;
function setup(stale = false) {
  let serverRevision = "held";
  const requests: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return { ok: true, status: 200, json: async () => url.endsWith("/layout") ? { revision: serverRevision, definitions: [], sections: [{ id: "One", order: 0, name: "One" }, { id: "Two", order: 1, name: "Two" }] } : { sections: ["One", "Two"] } };
    const body = JSON.parse(String(init.body));
    requests.push({ method: init.method, body });
    if (stale || body.expectedRevision !== serverRevision) return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: "foreign" }) };
    serverRevision = "committed";
    return { ok: true, status: 200, json: async () => ({ sections: ["Two", "One"], revision: serverRevision }) };
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => {
    const layout = useSlideLayoutSave("chapter");
    const sections = useSlideSections("chapter", layout);
    return { layout, sections };
  }, { wrapper });
  return { ...hook, requests, client, fetcher, foreignWrite: () => { serverRevision = "foreign"; } };
}
function mutate(sections: ReturnType<typeof useSlideSections>, operation: typeof operations[number]) {
  if (operation === "add") return sections.addSection({ name: "Three" });
  if (operation === "rename") return sections.renameSection({ oldName: "One", newName: "First" });
  if (operation === "delete") return sections.deleteSection("Empty");
  return sections.reorderSections(["Two", "One"]);
}
describe("guarded section mutations", () => {
  it.each(operations)("%s sends the held revision and adopts only the returned revision", async operation => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    let error: unknown;
    await act(async () => {
      try { await mutate(hook.result.current.sections, operation); } catch (caught) { error = caught; }
    });
    expect(hook.requests[0].body.expectedRevision).toBe("held");
    expect(error).toBeUndefined();
    expect(hook.result.current.layout.getHeldRevision()).toBe("committed");
    hook.foreignWrite();
    await act(async () => { await expect(hook.result.current.layout.save([])).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(hook.requests[1].body.expectedRevision).toBe("committed");
    hook.unmount(); hook.client.clear();
  });
  it.each(operations)("stale %s shows Reload guidance and preserves cached sections and revision", async operation => {
    const hook = setup(true);
    await waitFor(() => expect(hook.result.current.layout.ready).toBe(true));
    const readsBefore = hook.fetcher.mock.calls.filter(([, init]) => !init?.method).length;
    await act(async () => { await expect(mutate(hook.result.current.sections, operation)).rejects.toThrow(STALE_LAYOUT_MESSAGE); });
    expect(feedback.error).toHaveBeenCalledWith(STALE_LAYOUT_MESSAGE);
    expect(hook.result.current.layout.getHeldRevision()).toBe("held");
    expect(hook.fetcher.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(readsBefore);
    expect(hook.result.current.sections.sections).toEqual(["One", "Two"]);
    hook.unmount(); hook.client.clear();
  });
});
