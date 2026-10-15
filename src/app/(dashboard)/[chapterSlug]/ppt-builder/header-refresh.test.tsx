import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PPTBuilderPage from "./page";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import { toast } from "sonner";
const emptyMembers = { data: [] };
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "test" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ ChapterProvider: ({ children }: { children: React.ReactNode }) => children, useChapterContext: () => ({ selectedChapterId: "chapter-1" }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: emptyMembers, refetch: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const id = "11111111-1111-4111-8111-111111111111";
const statusUrl = `/api/ppt/jobs/${id}?chapterId=chapter-1`;
const downloadUrl = `/api/ppt/jobs/${id}/download?chapterId=chapter-1`;
const ready = { jobId: id, chapterId: "chapter-1", status: "READY", phase: "ready", queuePosition: null,
  slidesCount: 1, slideKeys: ["custom-key"], filename: "meeting.zip", artifactSize: 1024, etag: "ready",
  createdAt: "2026-10-15T04:00:00Z", startedAt: null, completedAt: "2026-10-15T04:00:42Z", expiresAt: "2026-10-16T04:00:42Z", error: null, statusUrl, downloadUrl };
let reads: number, posts: number, generated: boolean, fail: boolean;
let release: () => void, gate: Promise<void>, client: QueryClient;
function Probe() {
  const { data } = useSlideDefinitions("chapter-1");
  return <output aria-label="numbering">{data?.numberingStale ? "stale" : "fresh"}</output>;
}
function pointer(mode: "auto" | "manual") {
  const meetingDate = "2026-10-14", chapterId = "chapter-1";
  const storageKey = `ppt-builder-generation:${chapterId}:${meetingDate}:${mode}`;
  localStorage.setItem("ppt-builder-current-job:chapter-1", JSON.stringify({ chapterId, meetingDate, mode, storageKey }));
  localStorage.setItem(storageKey, JSON.stringify({ chapterId, meetingDate, jobId: id, statusUrl, downloadUrl }));
}
beforeEach(() => {
  localStorage.clear(); vi.mocked(toast.success).mockClear(); vi.mocked(toast.error).mockClear();
  reads = posts = 0; generated = fail = false;
  gate = new Promise<void>(done => { release = done; });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("slide-definitions?")) {
      reads++; if (generated) await gate;
      if (generated && fail) throw new Error("private secret backend failure");
      return Response.json({ data: [], numberingStale: !generated });
    }
    if (url === statusUrl) { generated = true; return Response.json(ready); }
    if (init?.method === "POST") { posts++; generated = true; return Response.json({ ...ready, deduplicated: false }, { status: 202 }); }
    if (url.endsWith("ppt-draft")) return Response.json({ payload: { slides: {}, enabled: {} }, revision: 1 });
    return Response.json({ data: [], slides: [], members: [] });
  });
});
afterEach(() => { release(); client.clear(); vi.restoreAllMocks(); });
function page() { return <QueryClientProvider client={client}><Probe /><PPTBuilderPage /></QueryClientProvider>; }
it.each(["explicit", "resume"])("Builder auto %s awaits chapter reads before completion", async flow => {
  if (flow === "resume") pointer("auto");
  render(page());
  if (flow === "explicit") {
    await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("stale"));
    fireEvent.click(await screen.findByRole("button", { name: "Auto Generate PPT" }));
  }
  await screen.findByRole("link", { name: "Download ZIP" });
  await waitFor(() => expect(reads).toBe(2));
  expect(toast.success).not.toHaveBeenCalled();
  await act(async () => release());
  await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("fresh"));
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
});
it.each(["explicit", "resume"])("Builder auto %s retains READY on sanitized read failure", async flow => {
  fail = true;
  if (flow === "resume") pointer("auto");
  render(page());
  if (flow === "explicit") fireEvent.click(await screen.findByRole("button", { name: "Auto Generate PPT" }));
  await screen.findByRole("link", { name: "Download ZIP" });
  await waitFor(() => expect(reads).toBe(2));
  await act(async () => release());
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("PPT is ready, but slide numbering could not be refreshed."));
  expect(screen.getByRole("alert")).not.toHaveTextContent(/private|secret/);
  expect(screen.getByRole("link", { name: "Download ZIP" })).toHaveAttribute("href", downloadUrl);
  expect(toast.success).not.toHaveBeenCalled();
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
});
it("manual Builder resume never invalidates or publishes chapter order from custom job keys", async () => {
  pointer("manual");
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(page());
  await screen.findByRole("link", { name: "Download ZIP" });
  expect(reads).toBe(1);
  expect(invalidate).not.toHaveBeenCalled();
  expect(posts).toBe(0);
  expect(screen.getByLabelText("numbering")).toHaveTextContent("stale");
});


// Preserve the original assertions; additionally exercise production cache defaults.
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: "authenticated", data: { user: { id: "admin", role: "SUPER_ADMIN", permissionRevision: "allowed" } } }) }));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
import { Providers } from "@/app/providers";
import { cleanup } from "@testing-library/react";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";

it("legacy auto explicit reselection replaces a same-job resumed read under actual Providers", async () => {
  const fixtureFetch = vi.mocked(globalThis.fetch).getMockImplementation()!;
  let armed = false;
  let oldRelease!: () => void;
  const oldGate = new Promise<void>(done => { oldRelease = done; });
  const refreshReads: { signal: AbortSignal; stale: boolean }[] = [];
  const outcomes: unknown[] = [];
  function HeaderResume() {
    const { resume } = usePptAutoGenerate();
    return <button onClick={() => { void resume({ chapterId: "chapter-1", meetingDate: "2026-10-14" })
      .then(value => { outcomes.push(value); }, error => { outcomes.push(error); }); }}>Resume header A</button>;
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === statusUrl) return Response.json(ready); // A's status cannot republish over B.
    if (url.includes("slide-definitions?") && armed) {
      reads++;
      const stale = !generated;
      const index = refreshReads.length;
      refreshReads.push({ signal: init!.signal as AbortSignal, stale });
      await (index === 0 ? oldGate : gate);
      return Response.json({ data: [], numberingStale: stale });
    }
    return fixtureFetch(input, init);
  });
  render(<Providers><Probe /><PPTBuilderPage /><HeaderResume /></Providers>);
  await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("stale"));
  localStorage.setItem("ppt-generation:chapter-1:2026-10-14", JSON.stringify({ chapterId: "chapter-1", meetingDate: "2026-10-14", jobId: id, statusUrl, downloadUrl }));
  armed = true;
  fireEvent.click(screen.getByRole("button", { name: "Resume header A" }));
  await waitFor(() => expect(refreshReads).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
  await waitFor(() => expect(refreshReads).toHaveLength(2));
  expect(refreshReads.map(read => read.stale)).toEqual([true, false]);
  expect(refreshReads[0].signal.aborted).toBe(true);
  await act(async () => oldRelease());
  expect(outcomes).toEqual([]);
  expect(toast.success).not.toHaveBeenCalled(); expect(toast.error).not.toHaveBeenCalled();
  await act(async () => release());
  await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
  expect(outcomes).toHaveLength(1); expect(outcomes[0]).toMatchObject({ jobId: id });
  expect(screen.getByLabelText("numbering")).toHaveTextContent("fresh");
  expect(toast.error).not.toHaveBeenCalled(); expect(posts).toBe(1);
});
it.each(["explicit", "resume"])("actual Providers legacy auto builder %s awaits reads and retains job download", async flow => {
  if (flow === "resume") pointer("auto");
  render(<Providers><Probe /><PPTBuilderPage /></Providers>);
  if (flow === "explicit") {
    await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("stale"));
    fireEvent.click(await screen.findByRole("button", { name: "Auto Generate PPT" }));
  }
  await screen.findByRole("link", { name: "Download ZIP" });
  await waitFor(() => expect(reads).toBe(2));
  expect(toast.success).not.toHaveBeenCalled();
  await act(async () => release());
  await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("fresh"));
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
  cleanup();
});
