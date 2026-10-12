import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

// Keep the page, sortable rows, handlers and query/mutation hooks real.
// Only the transport and unrelated panels are replaced. Drive the same
// drag-end callback DndContext receives; physical dragging belongs to Playwright.
const harness = vi.hoisted(() => ({ dragEnd: undefined as ((event: DragEndEvent) => void) | undefined }));
vi.mock("@dnd-kit/core", async importOriginal => {
  const real = await importOriginal<typeof import("@dnd-kit/core")>();
  return { ...real, DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
    harness.dragEnd = props.onDragEnd;
    return <real.DndContext {...props} />;
  } };
});
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";

function slide(id: string, section: string, displayOrder: number): SlideDefinition {
  return { id, slideKey: id, label: id, chapterId: "chapter", section, displayOrder,
    slideType: "STATIC", templateKey: "static", isEnabled: true, isCustom: false,
    config: {}, masterLayoutId: null };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const sections = ["Closing", "Opening"];
let rows: SlideDefinition[];
let hold: ReturnType<typeof deferred<void>> | undefined;
let sectionHold: ReturnType<typeof deferred<void>> | undefined;
let failRefetch: boolean;
let reads: number;
let reorders: string[][];
let client: QueryClient;

beforeEach(() => {
  window.history.replaceState({}, "", "/kronos/slide-manager");
  rows = [slide("c1", "Closing", 1), slide("o1", "Opening", 2), slide("o2", "Opening", 3), slide("o3", "Opening", 4), slide("o4", "Opening", 5)];
  reads = 0; reorders = []; hold = undefined; sectionHold = undefined; failRefetch = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("slide-sections")) return { ok: true, json: async () => ({ sections }) };
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      if (sectionHold && url.endsWith("/o1")) await sectionHold.promise;
      if (url.endsWith("/reorder")) {
        reorders.push(body.orderedIds);
        rows = body.orderedIds.map((id: string, i: number) => ({ ...rows.find(s => s.id === id)!, displayOrder: i + 1 }));
      } else {
        rows = rows.map(s => url.endsWith(`/${s.id}`) ? { ...s, ...body } : s);
      }
      return { ok: true, json: async () => ({ success: true }) };
    }
    if (url.includes("slide-definitions?")) {
      reads += 1;
      if (hold) await hold.promise;
      return { ok: !failRefetch, json: async () => ({ data: rows.map(s => ({ ...s })), sections }) };
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
});
afterEach(() => { hold?.resolve(); sectionHold?.resolve(); client.clear(); vi.unstubAllGlobals(); });

function order() {
  return screen.getAllByRole("button", { name: /^Preview / }).map(b => b.getAttribute("aria-label")!.replace("Preview ", ""));
}
async function open() {
  render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  await screen.findByRole("button", { name: "Preview o4" });
  await waitFor(() => expect(order()).toEqual(["c1", "o1", "o2", "o3", "o4"]));
}
function drag(activeId: string, overId: string) {
  act(() => harness.dragEnd!({ active: { id: activeId }, over: { id: overId } } as DragEndEvent));
}
function save() { fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ })); }

describe("02A real page and query hooks", () => {
  it("keeps a same-section saved order visible until delayed cache refresh completes", async () => {
    rows = rows.map(s => ({ ...s, section: "Opening" }));
    await open();
    drag("o2", "o1");
    hold = deferred<void>();
    save();
    await waitFor(() => expect(reads).toBe(2));
    expect(rows.map(s => s.id)).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    drag("o4", "o3");
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    await act(async () => { hold!.resolve(); });
  });

  it("retains the saved order during delayed refetch and preserves it through a second save", async () => {
    await open();
    drag("o2", "o1");
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    hold = deferred<void>();
    save();
    await waitFor(() => expect(reads).toBe(2));
    expect(rows.map(s => s.id)).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    drag("o4", "o3");
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    await act(async () => { hold!.resolve(); });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
    drag("o4", "o3");
    save();
    await waitFor(() => expect(reorders).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
    expect(order()).toEqual(["c1", "o2", "o1", "o4", "o3"]);
    expect(rows.map(s => s.id)).toEqual(["c1", "o2", "o1", "o4", "o3"]);
  });

  it("retains the local order and unsaved feedback when the final refetch fails", async () => {
    await open();
    drag("o2", "o1");
    hold = deferred<void>();
    save();
    await waitFor(() => expect(reads).toBe(2));
    failRefetch = true;
    await act(async () => { hold!.resolve(); });
    await waitFor(() => expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeEnabled());
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
  });

  it("refetches definitions once after all cross-section PUTs and the reorder", async () => {
    await open();
    drag("o1", "c1");
    drag("o2", "c1");
    save();
    await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
    expect(reads).toBe(2);
    expect(order()).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    expect(rows.map(s => [s.id, s.section])).toEqual([
      ["o1", "Closing"], ["o2", "Closing"], ["c1", "Closing"], ["o3", "Opening"], ["o4", "Opening"],
    ]);
  });

  it("keeps Save disabled while an earlier section PUT is still pending", async () => {
    await open();
    drag("o1", "c1");
    drag("o2", "c1");
    sectionHold = deferred<void>();
    save();
    await waitFor(() => expect(rows.find(s => s.id === "o2")!.section).toBe("Closing"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    drag("o4", "o3");
    expect(order()).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    await act(async () => { sectionHold!.resolve(); });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
    expect(rows.map(s => s.id)).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    expect(reads).toBe(2);
  });

  it("uses the refreshed server order when discarding local edits", async () => {
    await open();
    rows = [rows[0], rows[2], rows[1], rows[3], rows[4]];
    await act(async () => { await client.invalidateQueries({ queryKey: ["slide-definitions", "chapter"] }); });
    await waitFor(() => expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]));
    drag("o4", "o3");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
  });
});
