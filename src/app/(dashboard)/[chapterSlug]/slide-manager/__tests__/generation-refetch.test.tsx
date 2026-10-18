import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { StrictMode } from "react";
import { layoutFixture } from "./layout-fixture";
import { PptDownloadHeaderButton } from "@/components/ppt/PptDownloadHeaderButton";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import { cleanup, within } from "@testing-library/react";

// Real page -> GenerateDeckPanel -> auto-generation hook -> job hook ->
// onGenerated -> actual chapter query. Mock external I/O and unrelated panels.
const harness = vi.hoisted(() => ({
  dragEnd: undefined as ((event: DragEndEvent) => void) | undefined,
  chapterId: "chapter",
  permissionRevision: "allowed",
  pptMemberActive: true,
  headerMode: false,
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
vi.mock("@/contexts/ChapterContext", () => ({ ChapterProvider: ({ children }: { children: React.ReactNode }) => children, useChapterContext: () => ({
  selectedChapterId: harness.chapterId,
  selectedChapter: { id: harness.chapterId, name: "Fixture", meetingDay: "WEDNESDAY" },
}) }));
// No primary chapter: the UI must not depend on incidental session revision.
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: "authenticated", data: { user: harness.headerMode ? { id: "admin", permissionRevision: harness.permissionRevision, planKeys: ["ppt"], role: "LT_MEMBER", chapterId: harness.chapterId, memberId: "member", pptMemberActive: harness.pptMemberActive, allowedPages: ["/showrunner"] } : { id: "admin", role: "SUPER_ADMIN", chapterId: null, permissionRevision: harness.permissionRevision } } }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/fixture/slide-manager", useParams: () => ({ chapterSlug: "fixture" }) }));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: [] }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: [] }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";
import { Providers } from "@/app/providers";
import { cacheDeckNumberingIfNewer, captureDeckNumberingSelection, recordDeckNumberingDefinitions, reserveDeckNumberingSelection } from "@/lib/ppt/jobs/numbering";
import { buildNumberingFromCache, isDeckNumberingStale, parseCachedDeckNumbering } from "@/lib/ppt/deck-numbering-from-cache";

// Only persistence I/O is replaced; selection, publication and numbering stay real.
const numberingStore = vi.hoisted(() => ({ raw: null as unknown, writes: 0 }));
vi.mock("@/lib/prisma", () => {
  const chapter = {
    findUnique: async () => ({ lastDeckNumbering: numberingStore.raw, updatedAt: new Date("2026-10-15T00:00:00Z") }),
    update: async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
      numberingStore.raw = structuredClone(data.lastDeckNumbering); numberingStore.writes++;
    },
  };
  const tx = { chapter, $queryRaw: async () => [{ id: "chapter" }] };
  return { prisma: { chapter, $transaction: async (run: (value: typeof tx) => unknown) => run(tx) } };
});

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
let pollHold: ReturnType<typeof deferred> | null;
let polls: AbortSignal[];
let submissions: number;
let resumedPending: "QUEUED" | "RUNNING" | null;

beforeEach(() => {
  harness.chapterId = "chapter";
  harness.permissionRevision = "allowed";
  harness.pptMemberActive = true;
  harness.headerMode = false;
  window.history.replaceState({}, "", "/fixture/slide-manager");
  localStorage.clear(); feedback.error.mockClear(); feedback.success.mockClear();
  rows = ["a", "b"].map((id, i) => ({ id, slideKey: id, label: id,
    chapterId: "chapter", section: "Opening", displayOrder: i + 1,
    slideType: "STATIC", templateKey: "static", isEnabled: true,
    isCustom: false, config: {}, masterLayoutId: null }));
  fresh = true; generated = false; reads = 0; statusReads = 0; reuse = false; failRefetch = false;
  pollHold = null; polls = []; submissions = 0; resumedPending = null;
  hold = deferred(); refetchStarted = deferred();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  client.setQueryData(["slide-definitions", "other", false, false], { data: [], numberingStale: true });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("bni-fetch/status")) return Response.json({});
    if (url.endsWith("slide-sections")) return Response.json({ sections: ["Opening"] });
    if (url.endsWith("/layout")) {
      if (init?.method === "POST") {
        const { changes } = JSON.parse(String(init.body));
        rows = changes.map((change: Partial<SlideDefinition>) => ({ ...rows.find(row => row.id === change.id)!, ...change }));
        fresh = false;
      }
      return Response.json(layoutFixture(rows, ["Opening"]));
    }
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
      submissions++;
      expect(JSON.parse(String(init?.body))).toMatchObject({ chapterId: "chapter" });
      if (reuse) { fresh = true; generated = true; }
      return Response.json({ ...job(reuse), deduplicated: reuse }, { status: 202 });
    }
    if (url.startsWith("/api/ppt/jobs/")) {
      statusReads++;
      polls.push(init!.signal as AbortSignal);
      if (harness.permissionRevision === "revoked") return Response.json({}, { status: 403 });
      const gate = pollHold;
      if (gate) await gate.promise; // Deliberately late I/O, even after abort.
      if (init?.signal?.aborted) return Response.json(job(true));
      if (resumedPending) {
        const status = resumedPending; resumedPending = null;
        return Response.json({ ...job(false), status, phase: status === "RUNNING" ? "rendering" : "queued" });
      }
      fresh = true; generated = true;
      return Response.json(job(true));
    }
    throw new Error(`Unexpected fixture request: ${url}`);
  });
});
afterEach(() => { hold.resolve(); pollHold?.resolve(); client.clear(); onlineManager.setOnline(true); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function moveSaveGenerate() {
  const view = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
  await screen.findByRole("button", { name: "Preview b" });
  act(() => harness.dragEnd!({ active: { id: "b" }, over: { id: "a" } } as DragEndEvent));
  fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
  expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
  feedback.success.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
  return view;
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
    expect(feedback.success).toHaveBeenCalledTimes(1);
    expect(submissions).toBe(1);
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

  it.each(["QUEUED", "RUNNING"] as const)("reloads a saved %s job and awaits exactly one chapter refetch in StrictMode", async status => {
    pollHold = deferred();
    const old = await moveSaveGenerate();
    await waitFor(() => expect(polls).toHaveLength(1));
    const key = Object.keys(localStorage).find(key => key.startsWith("ppt-generation:"))!;
    const pointer = localStorage.getItem(key);
    old.unmount();
    expect(polls[0].aborted).toBe(true);
    client.clear();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    resumedPending = status;
    render(<StrictMode><QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider></StrictMode>);
    await waitFor(() => expect(polls.length).toBeGreaterThan(1));
    await screen.findByRole("button", { name: "Preview b" });
    const before = reads;
    expect(invalidate).not.toHaveBeenCalled();
    expect(feedback.success).not.toHaveBeenCalled();
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    // This retained server job is older than six minutes; both live pending
    // states truthfully display the existing long-running warning.
    await screen.findByText("Taking Longer Than Usual");
    expect(screen.getByRole("button", { name: "Auto Generate PPT" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).not.toBeInTheDocument();
    expect(invalidate).not.toHaveBeenCalled();
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(invalidate.mock.calls[0]).toEqual([{ queryKey: ["slide-definitions", "chapter"], refetchType: "none" }, { throwOnError: true }]);
    expect(reads).toBe(before + 1);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(feedback.success).toHaveBeenCalledTimes(1));
    expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview b" }).parentElement?.parentElement).toHaveTextContent("Slide 1");
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", job(true).downloadUrl);
    expect(localStorage.getItem(key)).toBe(pointer);
    expect(submissions).toBe(1);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("makes a resumed refetch failure visible while retaining the ready pointer and download", async () => {
    pollHold = deferred();
    const old = await moveSaveGenerate();
    await waitFor(() => expect(polls).toHaveLength(1));
    old.unmount(); client.clear(); failRefetch = true;
    render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
    await screen.findByRole("button", { name: "Preview b" });
    const before = reads;
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    await waitFor(() => expect(reads).toBe(before + 1));
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(feedback.error).toHaveBeenCalled());
    expect(feedback.success).not.toHaveBeenCalled();
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(Object.keys(localStorage).filter(key => key.startsWith("ppt-generation:"))).toHaveLength(1);
    expect(submissions).toBe(1);
  });

  it("never refreshes the new chapter when an old resumed response arrives after a chapter change", async () => {
    pollHold = deferred();
    const old = await moveSaveGenerate();
    await waitFor(() => expect(polls).toHaveLength(1));
    old.unmount(); client.clear();
    const view = render(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
    await waitFor(() => expect(polls).toHaveLength(2));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    harness.chapterId = "other";
    view.rerender(<QueryClientProvider client={client}><SlideManagerPage /></QueryClientProvider>);
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    expect(invalidate).not.toHaveBeenCalled();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(submissions).toBe(1);
  });

  it("rejects an old completion across the real auth-scoped provider remount and preserves live denial", async () => {
    pollHold = deferred();
    const old = await moveSaveGenerate();
    await waitFor(() => expect(polls).toHaveLength(1));
    old.unmount(); client.clear();
    const view = render(<Providers><SlideManagerPage /></Providers>);
    await waitFor(() => expect(polls).toHaveLength(2));
    const resumedSignal = polls[1];
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    harness.permissionRevision = "revoked";
    view.rerender(<Providers><SlideManagerPage /></Providers>);
    await waitFor(() => expect(polls).toHaveLength(3));
    expect(resumedSignal.aborted).toBe(true);
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/permission|access/i));
    expect(invalidate).not.toHaveBeenCalled();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).not.toBeInTheDocument();
    expect(submissions).toBe(1);
  });
});

// Header and page use the actual hooks and the same real React Query cache.
// Removing shared READY refresh must fail on GET count, badges and physical numbers.
function fullPage(header = true) {
  return <QueryClientProvider client={client}><SlideManagerPage />{header && <PptDownloadHeaderButton />}</QueryClientProvider>;
}
async function headerMoveSave() {
  harness.headerMode = true;
  const view = render(fullPage());
  await screen.findByRole("button", { name: "Preview b" });
  act(() => harness.dragEnd!({ active: { id: "b" }, over: { id: "a" } } as DragEndEvent));
  fireEvent.click(screen.getByRole("button", { name: /^Save Changes/ }));
  await waitFor(() => expect(reads).toBe(2));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Save Changes/ })).not.toBeInTheDocument());
  expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
  feedback.success.mockClear();
  return view;
}
function openHeader() {
  fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
}
function storedHeaderJob() {
  const meetingDate = defaultMeetingDate(new Date(), { meetingDay: "WEDNESDAY" });
  const key = `ppt-generation:chapter:${meetingDate}`;
  localStorage.setItem(key, JSON.stringify({ jobId: JOB_ID, chapterId: "chapter", meetingDate,
    statusUrl: job(true).statusUrl, downloadUrl: job(true).downloadUrl }));
  return key;
}
describe("K443 header full-page completion", { timeout: 15_000 }, () => {
  afterEach(() => cleanup());
  it.each([false, true])("Move/Save -> header READY awaits chapter GET and clears real numbering warnings (resume %s)", async resumed => {
    reuse = true;
    // Keep the page mounted when the header resumes, as in the persistent layout.
    const view = await headerMoveSave();
    if (resumed) {
      view.rerender(fullPage(false)); storedHeaderJob(); view.rerender(fullPage()); openHeader();
    } else {
      openHeader(); fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    }
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    await waitFor(() => expect(reads).toBe(3));
    if (!resumed) fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    expect(client.getQueryState(["slide-definitions", "other", false, false])?.isInvalidated).toBe(false);
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument());
    const nativeLink = screen.getByRole("link", { name: "Download Deck (ZIP)" });
    expect(nativeLink).toHaveAttribute("href", job(true).downloadUrl);
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(screen.getByRole("button", { name: "Preview b" }).parentElement?.parentElement).toHaveTextContent("Slide 1");
    expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numberingStale: false });
    expect(screen.queryByText(/Slide order changed/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Out of date/)).not.toBeInTheDocument();
    expect(submissions).toBe(resumed ? 0 : 1);
    expect(client.getQueryData(["slide-definitions", "other", false, false])).toMatchObject({ numberingStale: true });
  });
  it.each([false, true])("sanitizes refresh failure, keeps READY download and never resubmits (resume %s)", async resumed => {
    reuse = true; failRefetch = true;
    const view = await headerMoveSave();
    if (resumed) {
      view.rerender(fullPage(false)); storedHeaderJob(); view.rerender(fullPage()); openHeader();
    } else { openHeader(); fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" })); }
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    await waitFor(() => expect(reads).toBe(3));
    await act(async () => { hold.resolve(); });
    const dialog = screen.getByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("PPT is ready, but slide numbering could not be refreshed. Reload Slide Manager to try again."));
    expect(dialog).not.toHaveTextContent(/503|private|secret|Unable to generate/);
    expect(within(dialog).getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "fixture.zip");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Your Deck Is Ready");
    expect(within(dialog).queryByRole("button", { name: "Try Again" })).not.toBeInTheDocument();
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    expect(Object.keys(localStorage).filter(key => key.startsWith("ppt-generation:"))).toHaveLength(1);
    expect(submissions).toBe(resumed ? 0 : 1);
  });
  it.each([false, true].flatMap(resumed => ["chapter", "revocation", "unmount"].map(change => [resumed, change] as const)))("rejects obsolete header READY (resume %s, cleanup %s)", async (resumed, change) => {
    pollHold = deferred();
    const view = await headerMoveSave();
    if (resumed) { view.rerender(fullPage(false)); storedHeaderJob(); view.rerender(fullPage()); }
    else { openHeader(); fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" })); }
    await waitFor(() => expect(polls).toHaveLength(1));
    const invalidate = vi.spyOn(client, "invalidateQueries");
    if (change === "unmount") view.unmount();
    else {
      if (change === "chapter") harness.chapterId = "other";
      else harness.pptMemberActive = false;
      view.rerender(fullPage());
    }
    expect(polls[0].aborted).toBe(true);
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    expect(invalidate).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).not.toBeInTheDocument();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(submissions).toBe(resumed ? 0 : 1);
    view.unmount();
  });
  it.each([false, true].flatMap(resumed => ["chapter", "revocation", "unmount"].map(change => [resumed, change] as const)))("suppresses late header refetch errors (resume %s, cleanup %s)", async (resumed, change) => {
    reuse = true; failRefetch = true;
    const view = await headerMoveSave();
    const fixtureFetch = globalThis.fetch;
    const refreshSignals: AbortSignal[] = [];
    vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("slide-definitions?")) refreshSignals.push(init!.signal as AbortSignal);
      return fixtureFetch(input, init);
    });
    if (resumed) { view.rerender(fullPage(false)); storedHeaderJob(); view.rerender(fullPage()); }
    else { openHeader(); fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" })); }
    await waitFor(() => expect(reads).toBe(3));
    if (change === "unmount") view.unmount();
    else {
      if (change === "chapter") harness.chapterId = "other";
      else harness.pptMemberActive = false;
      view.rerender(fullPage());
    }
    expect(refreshSignals[0].aborted).toBe(true);
    await act(async () => { hold.resolve(); });
    expect(screen.queryByText(/PPT is ready, but slide numbering/)).not.toBeInTheDocument();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(submissions).toBe(resumed ? 0 : 1);
    view.unmount();
  });

  it.each([false, true])("header READY supersedes pending initial page GET with no cache (resume %s)", async resumed => {
    harness.headerMode = true; fresh = false; reuse = true;
    const initial = deferred();
    const fixtureFetch = globalThis.fetch;
    const readSignals: AbortSignal[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const isRead = String(input).includes("slide-definitions?");
      const first = isRead && readSignals.length === 0;
      if (isRead) readSignals.push(init!.signal as AbortSignal);
      const response = await fixtureFetch(input, init);
      if (first) await initial.promise;
      return response;
    });
    const view = render(fullPage(false));
    await waitFor(() => expect(reads).toBe(1));
    expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toBeUndefined();
    if (resumed) storedHeaderJob();
    view.rerender(fullPage()); openHeader();
    if (!resumed) fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    await waitFor(() => expect(reads).toBe(2));
    expect(readSignals[0].aborted).toBe(true);
    await act(async () => { initial.resolve(); });
    expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toBeUndefined();
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numbering: { a: { start: 1 } }, numberingStale: false }));
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(screen.getByRole("button", { name: "Preview a" }).parentElement?.parentElement).toHaveTextContent("Slide 1");
    expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument();
    expect(submissions).toBe(resumed ? 0 : 1);
    // With the first data now loaded, the actual page panel mounts and resumes
    // the header's durable pointer, performing its own READY refresh as well.
    expect(reads).toBe(3);
  });

  it.each([false, true])("offline header READY retains download and visible refresh error, reconnect reads without generation (resume %s)", async resumed => {
    reuse = true;
    const view = await headerMoveSave();
    act(() => onlineManager.setOnline(false));
    if (resumed) { view.rerender(fullPage(false)); storedHeaderJob(); view.rerender(fullPage()); }
    openHeader();
    if (!resumed) fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("PPT is ready, but slide numbering could not be refreshed."));
    expect(reads).toBe(2);
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", job(true).downloadUrl);
    expect(screen.queryByRole("button", { name: "Try Again" })).not.toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads).toBe(3));
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument());
    expect(submissions).toBe(resumed ? 0 : 1);
    expect(feedback.success).not.toHaveBeenCalled();
  });
  it("StrictMode header resumes READY exactly once without relying on the panel callback", async () => {
    fresh = false; harness.headerMode = true;
    const view = render(<StrictMode>{fullPage(false)}</StrictMode>);
    await screen.findByRole("button", { name: "Preview b" });
    storedHeaderJob(); pollHold = deferred();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    view.rerender(<StrictMode>{fullPage()}</StrictMode>);
    await waitFor(() => expect(polls.length).toBeGreaterThan(1));
    await act(async () => { pollHold!.resolve(); pollHold = null; });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument());
    expect(submissions).toBe(0);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(invalidate.mock.calls[0]).toEqual([{ queryKey: ["slide-definitions", "chapter"], refetchType: "none" }, { throwOnError: true }]);
    view.unmount();
  });
});


// Actual production Providers defaults and both real READY consumers. Keep the
// earlier 274-case assertions above intact; these expose the shared ownership race.
function seedProductionCache(scoped: QueryClient) {
  if (client !== scoped || !scoped.getQueryState(["slide-definitions", "chapter", false, false])) {
    client = scoped;
    client.setQueryData(["slide-definitions", "chapter", false, false], {
      data: rows, sections: ["Opening"], numberingStale: true,
      numbering: { a: { start: 2, end: 2 }, b: { start: 1, end: 1 } },
    });
  }
}
function ProductionCache({ children }: { children: React.ReactNode }) {
  seedProductionCache(useQueryClient());
  return children;
}
it.each(["old first", "old last"])("same-job reselection reads A after explicit publication over resumed A holding B (%s)", async responseOrder => {
  harness.headerMode = true;
  numberingStore.raw = null; numberingStore.writes = 0;
  const otherId = "22222222-2222-4222-8222-222222222222";
  const definitions = rows.map(row => ({ slideKey: row.slideKey, section: row.section }));
  const update = (jobId: string, slideKeys: string[]) => ({ chapterId: "chapter", jobId, slideKeys, slidesCount: 2,
    generatedAt: jobId === JOB_ID ? "2026-10-15T08:01:00Z" : "2026-10-15T09:01:00Z" });
  async function publish(jobId: string, keys: string[]) {
    const selection = (await reserveDeckNumberingSelection("chapter"))!;
    expect(await recordDeckNumberingDefinitions("chapter", jobId, jobId === JOB_ID ? definitions : [...definitions].reverse(), selection)).toBe(true);
    expect(await cacheDeckNumberingIfNewer(update(jobId, keys), { selection })).toBe(true);
  }
  await publish(JOB_ID, ["a", "b"]);
  await publish(otherId, ["b", "a"]);
  const heldReads: { signal: AbortSignal; snapshot: unknown; gate: ReturnType<typeof deferred> }[] = [];
  const gates = [deferred(), deferred()];
  const fixtureFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("slide-definitions?")) {
      const cache = parseCachedDeckNumbering(numberingStore.raw)!;
      const snapshot = { data: rows, sections: ["Opening"], numbering: buildNumberingFromCache(cache),
        numberingStale: isDeckNumberingStale(cache, definitions), numberingGeneratedAt: cache.generatedAt, numberingSlidesCount: cache.slidesCount };
      const gate = gates[heldReads.length];
      heldReads.push({ signal: init!.signal as AbortSignal, snapshot, gate });
      await gate.promise; // Capture before waiting; deliberately ignore abort.
      return Response.json(snapshot);
    }
    if (url.startsWith("/api/ppt/jobs/")) {
      statusReads++;
      const pollToken = await captureDeckNumberingSelection("chapter");
      expect(await cacheDeckNumberingIfNewer(update(JOB_ID, ["a", "b"]), { pollToken })).toBe(false);
      return Response.json({ ...job(true), slideKeys: ["a", "b"] });
    }
    if (url === "/api/ppt/auto-generate") {
      submissions++;
      expect(JSON.parse(String(init?.body))).toMatchObject({ chapterId: "chapter" });
      await publish(JOB_ID, ["a", "b"]);
      return Response.json({ ...job(true), slideKeys: ["a", "b"], deduplicated: true }, { status: 202 });
    }
    return fixtureFetch(input, init);
  });
  const tree = (header: boolean) => <Providers><ProductionCache><SlideManagerPage />{header && <PptDownloadHeaderButton />}</ProductionCache></Providers>;
  const view = render(tree(false));
  await screen.findByRole("button", { name: "Preview a" });
  const pointerKey = storedHeaderJob(); const pointer = localStorage.getItem(pointerKey);
  const writesBeforeResume = numberingStore.writes;
  view.rerender(tree(true));
  await waitFor(() => expect(heldReads).toHaveLength(1));
  expect(statusReads).toBe(1); expect(submissions).toBe(0);
  expect(numberingStore.writes).toBe(writesBeforeResume);
  expect(localStorage.getItem(pointerKey)).toBe(pointer);
  expect(heldReads[0].snapshot).toMatchObject({ numbering: { a: { start: 2 }, b: { start: 1 } }, numberingStale: true });
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
  await waitFor(() => expect(submissions).toBe(1));
  await waitFor(() => expect(heldReads).toHaveLength(2));
  expect(heldReads[0].signal.aborted).toBe(true);
  expect(heldReads[1].signal.aborted).toBe(false);
  expect(feedback.success).not.toHaveBeenCalled(); expect(feedback.error).not.toHaveBeenCalled();
  expect(screen.getAllByTitle(/Out of date, generate to refresh/)).toHaveLength(2);
  if (responseOrder === "old first") {
    await act(async () => gates[0].resolve());
    expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numberingStale: true });
    expect(feedback.success).not.toHaveBeenCalled(); expect(feedback.error).not.toHaveBeenCalled();
  }
  await act(async () => gates[1].resolve());
  await waitFor(() => expect(feedback.success).toHaveBeenCalledTimes(1));
  if (responseOrder === "old last") await act(async () => gates[0].resolve());
  expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numbering: { a: { start: 1 }, b: { start: 2 } }, numberingStale: false });
  expect(client.getQueryState(["slide-definitions", "chapter", false, false])?.isInvalidated).toBe(false);
  expect(screen.getByRole("button", { name: "Preview a" }).parentElement?.parentElement).toHaveTextContent("Slide 1");
  expect(screen.getByRole("button", { name: "Preview b" }).parentElement?.parentElement).toHaveTextContent("Slide 2");
  expect(screen.getAllByRole("button", { name: /^Preview [ab]$/ }).map(button => button.getAttribute("aria-label"))).toEqual(["Preview a", "Preview b"]);
  expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument();
  await act(async () => openHeader());
  expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", job(true).downloadUrl);
  expect(feedback.error).not.toHaveBeenCalled(); expect(submissions).toBe(1); expect(statusReads).toBe(1);
  expect(JSON.parse(localStorage.getItem(pointerKey)!)).toEqual(JSON.parse(pointer!));
  view.unmount();
});

describe("K443 concurrent header and page under actual Providers", () => {
  afterEach(() => cleanup());
  it.each([false, true].flatMap(strict => ["none", "header", "page"].map(leaving => [strict, leaving] as const)))("both resume; shared read survives READY and departure (StrictMode %s, leaving %s)", async (strict, leaving) => {
    harness.headerMode = true; fresh = false; storedHeaderJob();
    const statusGates = [deferred(), deferred(), deferred(), deferred()];
    const readSignals: AbortSignal[] = [];
    const fixtureFetch = globalThis.fetch;
    let statusCalls = 0;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/ppt/jobs/")) {
        const index = statusCalls++;
        await statusGates[index].promise;
      }
      if (url.includes("slide-definitions?")) readSignals.push(init!.signal as AbortSignal);
      return fixtureFetch(input, init);
    });
    const tree = (showPage = true, showHeader = true) => <Providers><ProductionCache>{showPage && <SlideManagerPage key="page" />}{showHeader && <PptDownloadHeaderButton key="header" />}</ProductionCache></Providers>;
    // The layout Providers is already mounted when route consumers appear.
    const shell = <Providers><ProductionCache>{null}</ProductionCache></Providers>;
    const view = render(strict ? <StrictMode>{shell}</StrictMode> : shell);
    view.rerender(strict ? <StrictMode>{tree()}</StrictMode> : tree());
    await waitFor(() => expect(statusCalls).toBe(strict ? 4 : 2));
    // Effects run page first, header second; StrictMode's first pair is obsolete.
    await act(async () => { statusGates[strict ? 2 : 0].resolve(); });
    await waitFor(() => expect(readSignals).toHaveLength(1));
    await act(async () => { statusGates[strict ? 3 : 1].resolve(); });
    await waitFor(() => expect(polls.filter(signal => !signal.aborted)).toHaveLength(2));
    expect(readSignals[0].aborted).toBe(false);
    expect(readSignals).toHaveLength(1);
    expect(feedback.success).not.toHaveBeenCalled();
    if (leaving !== "none") {
      const remaining = tree(leaving !== "page", leaving !== "header");
      view.rerender(strict ? <StrictMode>{remaining}</StrictMode> : remaining);
      expect(readSignals[0].aborted).toBe(false);
    }
    await act(async () => { hold.resolve(); statusGates.forEach(gate => gate.resolve()); });
    await waitFor(() => expect(screen.queryByTitle(/Out of date, generate to refresh/)).not.toBeInTheDocument());
    await waitFor(() => expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numberingStale: false }));
    expect(feedback.success).toHaveBeenCalledTimes(leaving === "page" ? 0 : 1);
    expect(feedback.error).not.toHaveBeenCalled();
    if (leaving !== "header") {
      openHeader();
      expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", job(true).downloadUrl);
    }
    expect(submissions).toBe(0);
  });
  it("offline header READY recovers stale page numbering using production reconnect defaults", async () => {
    harness.headerMode = true; fresh = false;
    render(<Providers><ProductionCache><SlideManagerPage /></ProductionCache></Providers>);
    await screen.findByRole("button", { name: "Preview b" });
    expect(client.getDefaultOptions().queries?.refetchOnReconnect).toBe(false);
    act(() => onlineManager.setOnline(false)); storedHeaderJob();
    cleanup();
    // New actor cache, still offline; both actual consumers resume the durable job.
    render(<Providers><ProductionCache><SlideManagerPage /><PptDownloadHeaderButton /></ProductionCache></Providers>);
    await screen.findByRole("link", { name: "Download Deck (ZIP)" }); openHeader();
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("PPT is ready, but slide numbering could not be refreshed."));
    expect(reads).toBe(0);
    expect(client.getQueryState(["slide-definitions", "chapter", false, false])?.isInvalidated).toBe(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads).toBe(1));
    await act(async () => { hold.resolve(); });
    await waitFor(() => expect(client.getQueryData(["slide-definitions", "chapter", false, false])).toMatchObject({ numberingStale: false }));
    expect(submissions).toBe(0);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", job(true).downloadUrl);
  });
});
