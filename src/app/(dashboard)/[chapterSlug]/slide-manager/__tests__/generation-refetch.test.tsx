import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

// Real page -> GenerateDeckPanel -> auto-generation hook -> job hook ->
// onGenerated -> actual chapter query. Mock external I/O and unrelated panels.
const harness = vi.hoisted(() => ({
  dragEnd: undefined as ((event: DragEndEvent) => void) | undefined,
  chapterId: "chapter",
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
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({
  selectedChapterId: harness.chapterId,
  selectedChapter: { id: harness.chapterId, name: "Fixture", meetingDay: "WEDNESDAY" },
}) }));
// No primary chapter: the UI must not depend on incidental session revision.
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "SUPER_ADMIN", chapterId: null } } }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: [] }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: [] }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
const JOB_ID = "11111111-1111-4111-8111-111111111111";
function job(ready: boolean) {
  return { jobId: JOB_ID, chapterId: "chapter", status: ready ? "READY" : "QUEUED",
    phase: ready ? "ready" : "queued", queuePosition: ready ? null : 1,
    slidesCount: ready ? 2 : null, slideKeys: ready ? ["b", "a"] : [],
    filename: ready ? "fixture.zip" : null, artifactSize: ready ? 123 : null,
    etag: ready ? "fixture" : null, createdAt: "2026-10-15T08:00:00.000Z",
    startedAt: null, completedAt: ready ? "2026-10-15T08:01:00.000Z" : null,
    expiresAt: ready ? "2026-10-16T08:01:00.000Z" : null, error: null,
    statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter`,
    downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter` };
}
let client: QueryClient;
let rows: SlideDefinition[];
let fresh: boolean;
let generated: boolean;
let reads: number;
let statusReads: number;
let hold: ReturnType<typeof deferred>;
let refetchStarted: ReturnType<typeof deferred>;
let reuse: boolean;
let failRefetch: boolean;

beforeEach(() => {
  harness.chapterId = "chapter";
  window.history.replaceState({}, "", "/fixture/slide-manager");
  localStorage.clear(); feedback.error.mockClear(); feedback.success.mockClear();
  rows = ["a", "b"].map((id, i) => ({ id, slideKey: id, label: id,
    chapterId: "chapter", section: "Opening", displayOrder: i + 1,
    slideType: "STATIC", templateKey: "static", isEnabled: true,
    isCustom: false, config: {}, masterLayoutId: null }));
  fresh = true; generated = false; reads = 0; statusReads = 0; reuse = false; failRefetch = false;
  hold = deferred(); refetchStarted = deferred();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  client.setQueryData(["slide-definitions", "other", false, false], { data: [], numberingStale: true });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("slide-sections")) return Response.json({ sections: ["Opening"] });
    if (url.endsWith("/reorder")) {
      const { orderedIds } = JSON.parse(String(init?.body));
      rows = orderedIds.map((id: string, i: number) => ({ ...rows.find(s => s.id === id)!, displayOrder: i + 1 }));
      fresh = false;
      return Response.json({ success: true });
    }
    if (url.includes("slide-definitions?")) {
      reads++;
      if (generated) { refetchStarted.resolve(); await hold.promise; }
      if (generated && failRefetch) return Response.json({}, { status: 503 });
      const order = fresh ? rows : [...rows].reverse();
      return Response.json({ data: rows, sections: ["Opening"], numberingStale: !fresh,
        numbering: Object.fromEntries(order.map((s, i) => [s.id, { start: i + 1, end: i + 1 }])),
        numberingGeneratedAt: "2026-10-15T08:01:00.000Z", numberingSlidesCount: 2 });
    }
    if (url === "/api/ppt/auto-generate") {
      expect(JSON.parse(String(init?.body))).toMatchObject({ chapterId: "chapter" });
      if (reuse) { fresh = true; generated = true; }
      return Response.json({ ...job(reuse), deduplicated: reuse }, { status: 202 });
    }
    if (url.startsWith("/api/ppt/jobs/")) {
      statusReads++; fresh = true; generated = true;
      return Response.json(job(true));
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
});
afterEach(() => { hold.resolve(); client.clear(); vi.unstubAllGlobals(); });

async function moveSaveGenerate() {
  render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  await screen.findByRole("button", { name: "Preview b" });
  act(() => harness.dragEnd!({ active: { id: "b" }, over: { id: "a" } } as DragEndEvent));
  fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
  expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
  feedback.success.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
}

describe("K1.1 actual Slide Manager generation callback", { timeout: 15_000 }, () => {
  it.each([false, true])("awaits chapter-specific numbering refetch after Move/Save/generate (READY reuse: %s)", async readyReuse => {
    reuse = readyReuse;
    await moveSaveGenerate();
    await waitFor(() => expect(reads).toBe(3));
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(statusReads).toBe(readyReuse ? 0 : 1);
    expect(client.getQueryState(["slide-definitions", "other", false, false])?.isInvalidated).toBe(false);
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(feedback.success).toHaveBeenCalledWith("ZIP ready with 2 slides"));
    expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument();
    const preview = screen.getByRole("button", { name: "Preview b" });
    expect(preview.closest("[data-slide-id]") ?? preview.parentElement?.parentElement).toHaveTextContent("Slide 1");
    expect(client.getQueryData(["slide-definitions", "other", false, false])).toMatchObject({ numberingStale: true });
  });

  it("reports refetch failure without announcing fresh numbering", async () => {
    reuse = true; failRefetch = true;
    await moveSaveGenerate();
    await waitFor(() => expect(reads).toBe(3));
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(feedback.error).toHaveBeenCalled());
    expect(feedback.success).not.toHaveBeenCalled();
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
  });
});
