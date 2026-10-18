import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import { useSlideDefinitions, useUpdateSlide, type SlideDefinition } from "@/hooks/useSlideDefinitions";

// Keep the page, sortable rows, handlers and query/mutation hooks real.
// Only the transport and unrelated panels are replaced. Drive the same
// drag-end callback DndContext receives; physical dragging belongs to Playwright.
const harness = vi.hoisted(() => ({
  chapter: "chapter",
  dragEnd: undefined as ((event: DragEndEvent) => void) | undefined,
  addSlide: undefined as ((data: { slideKey: string; label: string; slideType: string; section: string; templateKey: string }) => Promise<void>) | undefined,
}));
const feedback = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: feedback }));
vi.mock("@dnd-kit/core", async importOriginal => {
  const real = await importOriginal<typeof import("@dnd-kit/core")>();
  return { ...real, DndContext: (props: React.ComponentProps<typeof real.DndContext>) => {
    harness.dragEnd = props.onDragEnd;
    return <real.DndContext {...props} />;
  } };
});
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: harness.chapter }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: (props: { onAdd: NonNullable<typeof harness.addSlide> }) => { harness.addSlide = props.onAdd; return null; } }));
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
let sections = ["Closing", "Opening"];
let rows: SlideDefinition[];
let archives: SlideDefinition[];
let hold: ReturnType<typeof deferred<void>> | undefined;
let sectionHold: ReturnType<typeof deferred<void>> | undefined;
let failRefetch: boolean;
let failedPutId: string | undefined;
let failReorder: boolean;
let reads: number;
let reorders: string[][];
let client: QueryClient;
let layoutVersion: number;
let foreignBeforeToggle: boolean;
let foreignAfterSection: boolean;

beforeEach(() => {
  harness.chapter = "chapter";
  window.history.replaceState({}, "", "/kronos/slide-manager");
  rows = [slide("c1", "Closing", 1), slide("o1", "Opening", 2), slide("o2", "Opening", 3), slide("o3", "Opening", 4), slide("o4", "Opening", 5)];
  sections = ["Closing", "Opening"]; archives = [];
  reads = 0; reorders = []; hold = undefined; sectionHold = undefined; failRefetch = false; failedPutId = undefined;
  failReorder = false;
  layoutVersion = 0; foreignBeforeToggle = false;
  foreignAfterSection = false;
  feedback.error.mockClear(); feedback.success.mockClear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("slide-sections")) {
      if (init?.method) {
        const body = JSON.parse(String(init.body));
        if (body.expectedRevision !== `revision-${layoutVersion}`) return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: `revision-${layoutVersion}` }) };
        if (init.method === "POST") sections = [...sections, body.name];
        if (init.method === "DELETE") sections = sections.filter(s => s !== body.name);
        if (body.action === "rename") { sections = sections.map(s => s === body.oldName ? body.newName : s); rows = rows.map(s => s.section === body.oldName ? { ...s, section: body.newName } : s); }
        if (body.action === "reorder") { sections = body.orderedSections; rows = [...rows].sort((a, b) => sections.indexOf(a.section) - sections.indexOf(b.section) || a.displayOrder - b.displayOrder).map((s, i) => ({ ...s, displayOrder: i + 1 })); }
        layoutVersion += 1;
        const revision = `revision-${layoutVersion}`;
        if (foreignAfterSection) {
          rows = rows.map(s => s.id === "o4" ? { ...s, isEnabled: false } : s);
          layoutVersion += 1;
        }
        return { ok: true, status: 200, json: async () => ({ sections, revision }) };
      }
      return { ok: true, json: async () => ({ sections, revision: `revision-${layoutVersion}` }) };
    }
    if (url.endsWith("/layout")) {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        if (foreignBeforeToggle && body.changes.every((c: { displayOrder?: number }) => c.displayOrder === undefined)) { rows = [rows[0], rows[1], rows[2], rows[4], rows[3]].map((r, i) => ({ ...r, displayOrder: i + 1, isEnabled: r.id === "o4" ? false : r.isEnabled })); layoutVersion += 1; }
        if (sectionHold) await sectionHold.promise;
        if (failReorder || body.expectedRevision !== `revision-${layoutVersion}`) return { ok: false, status: 409, json: async () => ({ code: "STALE_LAYOUT", currentRevision: `revision-${layoutVersion}` }) };
        if (failedPutId) return { ok: false, status: 500, json: async () => ({ error: "Layout save failed" }) };
        if (body.changes.every((c: { displayOrder?: number }) => c.displayOrder !== undefined)) {
          rows = body.changes.map((change: Partial<SlideDefinition>) => ({ ...rows.find(s => s.id === change.id)!, ...change }));
          reorders.push(rows.map(s => s.id));
        } else rows = rows.map(row => ({ ...row, ...body.changes.find((c: { id: string }) => c.id === row.id) }));
        layoutVersion += 1;
      }
      return { ok: true, status: 200, json: async () => ({ revision: `revision-${layoutVersion}`, definitions: rows.map(({ id, displayOrder, isEnabled, section }) => ({ id, displayOrder, isEnabled, section })), sections: sections.map((name, order) => ({ id: name, order, name })) }) };
    }
    if (init?.method === "POST") {
      let created: SlideDefinition | undefined;
      if (url.endsWith("/clone")) {
        const original = rows.find(s => url.endsWith(`/${s.id}/clone`))!;
        created = { ...original, id: "copy", slideKey: "copy", label: "copy" };
        rows = [...rows, created].map((s, i) => ({ ...s, displayOrder: i + 1 }));
      } else if (url.endsWith("/restore")) {
        const { slideIds } = JSON.parse(String(init.body));
        const restored = archives.filter(s => slideIds.includes(s.id)).map(s => ({ ...s, isArchived: false }));
        rows = [...rows, ...restored].sort((a, b) => a.displayOrder - b.displayOrder).map((s, i) => ({ ...s, displayOrder: i + 1 }));
        archives = archives.filter(s => !slideIds.includes(s.id));
        layoutVersion += 1;
        return { ok: true, json: async () => ({ restoredSlideIds: slideIds, data: restored }) };
      } else if (url.endsWith("/slide-definitions")) {
        const body = JSON.parse(String(init.body));
        created = { ...slide(body.slideKey, body.section, rows.length + 1), ...body };
        rows = [...rows, created!];
      }
      if (!created) throw new Error(`Unexpected fixture POST: ${url}`);
      layoutVersion += 1;
      return { ok: true, json: async () => ({ data: created }) };
    }
    if (init?.method === "DELETE") {
      const archived = rows.find(s => url.endsWith(`/${s.id}`))!;
      archives.push({ ...archived, isArchived: true });
      rows = rows.filter(s => s.id !== archived.id).map((s, i) => ({ ...s, displayOrder: i + 1 }));
      layoutVersion += 1;
      return { ok: true, json: async () => ({ deletedSlideIds: [archived.id] }) };
    }
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      if (foreignBeforeToggle && "isEnabled" in body) { rows = [rows[0], rows[1], rows[2], rows[4], rows[3]].map((r, i) => ({ ...r, displayOrder: i + 1, isEnabled: r.id === "o4" ? false : r.isEnabled })); layoutVersion += 1; }
      if (sectionHold && url.endsWith("/o1")) await sectionHold.promise;
      if (failedPutId && url.endsWith(`/${failedPutId}`)) return { ok: false, json: async () => ({ error: "Section PUT failed" }) };
      if (url.endsWith("/reorder")) {
        reorders.push(body.orderedIds);
        if (failReorder) return { ok: false, status: 409, json: async () => ({ code: "SLIDE_ORDER_CHANGED", error: "The slide list changed. Reload slides and retry the reorder." }) };
        rows = body.orderedIds.map((id: string, i: number) => ({ ...rows.find(s => s.id === id)!, displayOrder: i + 1 }));
      } else {
        rows = rows.map(s => url.endsWith(`/${s.id}`) ? { ...s, ...body } : s);
        if ("isEnabled" in body || "section" in body) layoutVersion += 1;
      }
      return { ok: true, json: async () => ({ success: true }) };
    }
    if (url.includes("slide-definitions?")) {
      reads += 1;
      if (hold) await hold.promise;
      const inventory = url.includes("includeArchived=true") ? [...rows, ...archives] : rows;
      return { ok: !failRefetch, json: async () => ({ data: inventory.map(s => ({ ...s })), sections }) };
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
});
afterEach(() => { hold?.resolve(); sectionHold?.resolve(); client.clear(); vi.unstubAllGlobals(); });

function order() {
  return screen.getAllByRole("button", { name: /^Preview / }).map(b => b.getAttribute("aria-label")!.replace("Preview ", ""));
}
async function open() {
  const rendered = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  await screen.findByRole("button", { name: "Preview o4" });
  await waitFor(() => expect(order()).toEqual(["c1", "o1", "o2", "o3", "o4"]));
  await waitFor(() => expect(within(document.getElementById("slide-o1")!).getByRole("switch")).toBeEnabled());
  reads = 1; // Baseline acquisition has completed; count subsequent refreshes.
  return rendered;
}
function drag(activeId: string, overId: string) {
  act(() => harness.dragEnd!({ active: { id: activeId }, over: { id: overId } } as DragEndEvent));
}
function save() { fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ })); }

// Shared CI runner load can push page rendering and save/refetch flows past Vitest's 5s default.
describe("02A real page and query hooks", { timeout: 15_000 }, () => {
  async function twoSaves() {
    await waitFor(() => expect(within(document.getElementById("slide-o1")!).getByRole("switch")).toBeEnabled());
    drag("o2", "o1"); save();
    await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument());
    drag("o4", "o3"); save();
    await waitFor(() => expect(reorders).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument());
    expect(order()).toEqual(rows.map(s => s.label));
    expect(screen.queryByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.")).not.toBeInTheDocument();
  }
  it("toggle then drag then two Saves succeeds without a false self-conflict", async () => {
    await open();
    const toggle = within(document.getElementById("slide-o1")!).getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    await twoSaves();
    expect(rows.find(s => s.id === "o1")!.isEnabled).toBe(false);
  });
  it("stale Section Options move shows reload guidance and keeps the displayed layout", async () => {
    await open();
    const displayed = order();
    const readsBefore = reads;
    // Another tab has committed its Save, while this tab still holds revision 0.
    layoutVersion += 1;
    rows = [rows[0], rows[2], rows[1], rows[3], rows[4]].map((s, i) => ({ ...s, displayOrder: i + 1 }));
    fireEvent.keyDown(screen.getAllByTitle("Section Options")[0], { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move Down in Flow" }));
    await waitFor(() => expect(feedback.error).toHaveBeenCalledWith("Slide Manager changed elsewhere. Reload to see the latest, then redo your change."));
    expect(order()).toEqual(displayed);
    expect(sections).toEqual(["Closing", "Opening"]);
    expect(rows.map(s => s.id)).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(reads).toBe(readsBefore);
  });
  it("section moves hold drag and structural controls until definitions refresh", async () => {
    await open();
    hold = deferred<void>();
    fireEvent.keyDown(screen.getAllByTitle("Section Options")[0], { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move Down in Flow" }));
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByRole("button", { name: "Add Section" })).toBeDisabled();
    const displayed = order();
    drag("o2", "o1");
    expect(order()).toEqual(displayed);
    await act(async () => { hold!.resolve(); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add Section" })).toBeEnabled());
    expect(order()).toEqual(["o1", "o2", "o3", "o4", "c1"]);
  });
  it("a section refresh displays a foreign write with its revision so the next drag Save preserves it", async () => {
    await open();
    foreignAfterSection = true;
    fireEvent.keyDown(screen.getAllByTitle("Section Options")[0], { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move Down in Flow" }));
    await waitFor(() => expect(sections).toEqual(["Opening", "Closing"]));
    await waitFor(() => expect(order()).toEqual(["o1", "o2", "o3", "o4", "c1"]));
    drag("o2", "o1");
    save();
    await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument());
    expect(order()).toEqual(["o2", "o1", "o3", "o4", "c1"]);
    expect(rows.find(s => s.id === "o4")!.isEnabled).toBe(false);
    expect(feedback.error).not.toHaveBeenCalled();
  });
  it.each(["A->B", "A->B->A"])("late section success after %s cannot clear the current page draft", async transition => {
    const mounted = await open();
    const transport = fetch;
    const started = deferred<void>();
    const response = deferred<void>();
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const result = await transport(input, init);
      if (String(input).endsWith("slide-sections") && init?.method === "PATCH") {
        started.resolve(); await response.promise;
      }
      return result;
    });
    fireEvent.keyDown(screen.getAllByTitle("Section Options")[0], { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move Down in Flow" }));
    await act(async () => { await started.promise; });
    harness.chapter = "other";
    mounted.rerender(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Add Section" })).toBeEnabled());
    if (transition === "A->B->A") {
      harness.chapter = "chapter";
      mounted.rerender(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
      await waitFor(() => expect(screen.getByRole("button", { name: "Add Section" })).toBeEnabled());
    }
    drag("o2", "o1");
    const draft = order();
    feedback.success.mockClear(); feedback.error.mockClear();
    await act(async () => { response.resolve(); });
    expect(order(), "stale section completion must leave the current page draft visible").toEqual(draft);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });
  it("late section creation after A->B cannot close or clear B's section dialog draft", async () => {
    const mounted = await open();
    const transport = fetch;
    const started = deferred<void>();
    const response = deferred<void>();
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const result = await transport(input, init);
      if (String(input).endsWith("slide-sections") && init?.method === "POST") {
        started.resolve(); await response.promise;
      }
      return result;
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Section" }));
    fireEvent.change(screen.getByLabelText("Section Name"), { target: { value: "Three" } });
    fireEvent.submit(screen.getByLabelText("Section Name").closest("form")!);
    await act(async () => { await started.promise; });
    harness.chapter = "other";
    mounted.rerender(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
    await waitFor(() => expect(document.getElementById("slide-o1")!.querySelector('[role="switch"]')).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Section Name"), { target: { value: "Draft for B" } });
    feedback.success.mockClear(); feedback.error.mockClear();
    await act(async () => { response.resolve(); });
    expect(screen.queryByLabelText("Section Name"), "stale section success must keep B's dialog draft open").toHaveValue("Draft for B");
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });
  it("dirty draft disables structural operations with a save/discard tooltip", async () => {
    await open(); drag("o2", "o1");
    const tooltip = "Save or discard your layout changes first";
    const controls = [screen.getByRole("button", { name: "Add Slide" }), screen.getByRole("button", { name: "Add Section" }), screen.getByRole("button", { name: "Delete c1" }), ...screen.getAllByRole("button", { name: "Use This Slide Again" }), ...screen.getAllByRole("button", { name: "Section Options" })];
    for (const control of controls) { expect(control).toBeDisabled(); expect(control).toHaveAttribute("title", tooltip); fireEvent.click(control); }
    expect(rows).toHaveLength(5); expect(archives).toHaveLength(0);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByRole("button", { name: "Add Slide" })).toBeEnabled();
  });
  it("Sol HIGH 1: foreign change during toggle cannot bless the held drag draft", async () => {
    await open(); drag("o2", "o1"); foreignBeforeToggle = true;
    fireEvent.click(within(document.getElementById("slide-o1")!).getByRole("switch"));
    await screen.findByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    save();
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(rows.map(s => s.id)).toEqual(["c1", "o1", "o2", "o4", "o3"]);
    expect(rows.find(s => s.id === "o4")!.isEnabled).toBe(false);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(reorders).toHaveLength(0);
  });
  it.each(["create", "clone", "archive", "restore", "section add", "section rename", "section reorder", "section delete", "content edit"])("%s keeps page Save working", async action => {
    if (action === "section delete") sections.push("Empty");
    await open();
    if (action === "create") await act(async () => { await harness.addSlide!({ slideKey: "created", label: "created", slideType: "STATIC", templateKey: "blank", section: "Opening" }); });
    if (action === "clone") { fireEvent.click(within(document.getElementById("slide-o4")!).getByRole("button", { name: "Use This Slide Again" })); await screen.findByRole("button", { name: "Preview copy" }); }
    if (action === "archive" || action === "restore") {
      vi.stubGlobal("confirm", () => true);
      fireEvent.click(screen.getByRole("button", { name: "Delete c1" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "Preview c1" })).not.toBeInTheDocument());
      await waitFor(() => expect(within(document.getElementById("slide-o1")!).getByRole("switch")).toBeEnabled());
      if (action === "restore") {
        const undo = feedback.success.mock.calls.find(([, options]) => options?.action?.label === "Undo")![1].action.onClick;
        await act(async () => { await undo(); });
        await screen.findByRole("button", { name: "Preview c1" });
      }
    }
    if (action === "section add") {
      fireEvent.click(screen.getByRole("button", { name: "Add Section" }));
      fireEvent.change(screen.getByLabelText("Section Name"), { target: { value: "Extra" } });
      fireEvent.submit(screen.getByLabelText("Section Name").closest("form")!);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    if (["section rename", "section reorder", "section delete"].includes(action)) {
      const trigger = screen.getAllByTitle("Section Options")[action === "section delete" ? 2 : 0];
      fireEvent.keyDown(trigger, { key: "Enter" });
      const name = action === "section rename" ? "Rename Section" : action === "section reorder" ? "Move Down in Flow" : "Delete Section";
      fireEvent.click(await screen.findByRole("menuitem", { name }));
      if (action === "section rename") {
        fireEvent.change(screen.getByLabelText("New Section Name"), { target: { value: "Renamed" } });
        fireEvent.submit(screen.getByLabelText("New Section Name").closest("form")!);
        await waitFor(() => expect(sections).toContain("Renamed"));
      }
      if (action === "section delete") {
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete Section" }));
        await waitFor(() => expect(sections).not.toContain("Empty"));
      }
      if (action === "section reorder") await waitFor(() => expect(sections).toEqual(["Opening", "Closing"]));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    if (action === "content edit") {
      rows = rows.map(s => s.id === "o3" ? { ...s, config: { text: "Other tab content" } } : s);
      // Content doesn't bump the layout revision (real route proof is in PG).
    }
    await twoSaves();
    if (action === "content edit") expect(rows.find(s => s.id === "o3")!.config).toEqual({ text: "Other tab content" });
  });
  it("Reload renders snapshot A layout even when the metadata read observed B during A->B->A", async () => {
    await open();
    drag("o2", "o1"); failReorder = true; save();
    await screen.findByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    failReorder = false;
    const stateA = structuredClone(rows);
    const flowA = [...sections];
    const transport = globalThis.fetch;
    let readsB = 0;
    vi.stubGlobal("fetch", async (input: string | URL | Request, options?: RequestInit) => {
      if (String(input).includes("slide-definitions?") && !options?.method) {
        readsB += 1;
        // This independent read saw B. A was restored before layout GET.
        const metadataB = [stateA[0], stateA[2], stateA[1], stateA[4], stateA[3]].map((row, i) => ({ ...row, displayOrder: i + 1, isEnabled: false, section: "Wrong flow" }));
        return { ok: true, json: async () => ({ data: metadataB, sections: ["Wrong flow"] }) };
      }
      return transport(input, options);
    });
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument());
    expect(readsB).toBe(1);
    expect(order()).toEqual(stateA.map(row => row.id));
    expect(within(document.getElementById("slide-o1")!).getByRole("switch")).toBeChecked();
    expect(screen.queryByText("Wrong flow")).not.toBeInTheDocument();
    expect(sections).toEqual(flowA);
    // Another B writer now makes the coherent A view stale; retain its drag.
    rows = [stateA[0], stateA[2], stateA[1], stateA[3], stateA[4]].map((row, i) => ({ ...row, displayOrder: i + 1 }));
    layoutVersion += 1;
    drag("o4", "o3"); save();
    await screen.findByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    expect(reorders).toHaveLength(0);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(order()).toEqual(["c1", "o1", "o2", "o4", "o3"]);
  });
  it("02E stale tab keeps edits visible until explicit Reload replaces them with the winner", async () => {
    await open();
    drag("o2", "o1");
    rows = [rows[0], rows[1], rows[2], rows[4], rows[3]].map((s, i) => ({ ...s, displayOrder: i + 1 }));
    layoutVersion += 1;
    const winner = rows.map(s => s.id);
    save();
    await screen.findByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(rows.map(s => s.id)).toEqual(winner);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(order()).toEqual(winner));
    expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument();
    expect(screen.queryByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.")).not.toBeInTheDocument();
  });
  it("retains an unsaved order draft and server positions when reorder rejects a stale list with 409", async () => {
    await open(); const before = rows.map(s => ({ ...s }));
    drag("o2", "o1"); failReorder = true; save();
    await waitFor(() => expect(feedback.error).toHaveBeenCalledWith("Slide Manager changed elsewhere. Reload to see the latest, then redo your change."));
    expect(rows).toEqual(before);
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled();
    expect(feedback.success).not.toHaveBeenCalled();
  });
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
    await waitFor(() => expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled());
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
  });

  it("refetches definitions once after the atomic cross-section layout save", async () => {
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

  it("keeps Save disabled while the atomic section and order save is still pending", async () => {
    await open();
    drag("o1", "c1");
    drag("o2", "c1");
    sectionHold = deferred<void>();
    save();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    expect(reorders).toHaveLength(0);
    expect(reads).toBe(1);
    expect(rows.find(s => s.id === "o1")!.section).toBe("Opening");
    expect(rows.find(s => s.id === "o2")!.section).toBe("Opening");
    drag("o4", "o3");
    expect(order()).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    await act(async () => { sectionHold!.resolve(); });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
    expect(rows.map(s => s.id)).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    expect(reads).toBe(2);
  });

  it("holds Save, Discard and drag until an atomic save fails without partial writes", async () => {
    await open();
    drag("o1", "c1");
    drag("o2", "c1");
    sectionHold = deferred<void>();
    failedPutId = "o2";
    save();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled());
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    save();
    drag("o4", "o3");
    expect(order()).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    expect(reorders).toHaveLength(0);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();

    await act(async () => { sectionHold!.resolve(); });
    await waitFor(() => expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
    expect(order()).toEqual(["o1", "o2", "c1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(feedback.error).toHaveBeenCalledWith("Layout save failed");
    expect(reorders).toHaveLength(0);
    expect(reads).toBe(1);
    expect(rows.find(s => s.id === "o1")!.section).toBe("Opening");
    expect(rows.find(s => s.id === "o2")!.section).toBe("Opening");
  });

  it("a dirty toggle saves only enabled state and leaves the drag draft unsaved", async () => {
    await open(); drag("o2", "o1");
    const toggle = within(document.getElementById("slide-o1")!).getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeEnabled());
    await waitFor(() => expect(rows.find(s => s.id === "o1")!.isEnabled).toBe(false));
    expect(rows.map(s => s.id)).toEqual(["c1", "o1", "o2", "o3", "o4"]);
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    save(); await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Unsaved changes" })).not.toBeInTheDocument());
  });
  it("still rolls a toggle back when the atomic toggle fails", async () => {
    await open();
    failedPutId = "o1";
    const toggle = within(document.getElementById("slide-o1")!).getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(rows.find(s => s.id === "o1")!.isEnabled).toBe(true);
    expect(reads).toBe(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Layout save failed");
  });

  it("preserves a dirty drag draft through a rejected atomic toggle", async () => {
    await open();
    drag("o2", "o1");
    failedPutId = "o1";
    const toggle = within(document.getElementById("slide-o1")!).getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByText("Layout save failed")).toBeVisible());
    expect(toggle).toBeChecked();
    expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]);
    expect(screen.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Save Changes/ })).toBeEnabled();
    expect(reorders).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Layout save failed");
  });

  it("awaits an ordinary successful update's refresh without reporting GET failure as PUT failure", async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const query = renderHook(() => useSlideDefinitions("chapter"), { wrapper });
    const update = renderHook(() => useUpdateSlide("chapter"), { wrapper });
    await waitFor(() => expect(query.result.current.isSuccess).toBe(true));
    hold = deferred<void>();
    failRefetch = true;
    let settled = false;
    let writeError: unknown;
    let writing!: Promise<void>;
    act(() => {
      writing = update.result.current.mutateAsync({ slideId: "o1", label: "Updated label" })
        .then(() => { settled = true; }, error => { settled = true; writeError = error; });
    });
    await waitFor(() => expect(reads).toBe(2));
    expect(rows.find(s => s.id === "o1")!.label).toBe("Updated label");
    expect(settled).toBe(false);
    await act(async () => { hold!.resolve(); await writing; });
    expect(settled).toBe(true);
    expect(writeError).toBeUndefined();
    await waitFor(() => expect(update.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(query.result.current.isError).toBe(true));
  });

  it("Discard retains the paired snapshot until explicit Reload fetches a new layout", async () => {
    await open();
    rows = [rows[0], rows[2], rows[1], rows[3], rows[4]].map((row, i) => ({ ...row, displayOrder: i + 1 }));
    layoutVersion += 1;
    await act(async () => { await client.invalidateQueries({ queryKey: ["slide-definitions", "chapter"] }); });
    // A background metadata read must not replace layout under the held hash.
    expect(order()).toEqual(["c1", "o1", "o2", "o3", "o4"]);
    drag("o4", "o3");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(order()).toEqual(["c1", "o1", "o2", "o3", "o4"]);
    drag("o4", "o3"); save();
    await screen.findByText("Slide Manager changed elsewhere. Reload to see the latest, then redo your change.");
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(order()).toEqual(["c1", "o2", "o1", "o3", "o4"]));
  });
});
