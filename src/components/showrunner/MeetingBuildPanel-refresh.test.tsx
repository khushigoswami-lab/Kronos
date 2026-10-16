import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MeetingBuildPanel } from "./MeetingBuildPanel";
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
let reads: number, posts: number, patches: number, generated: boolean, fail: boolean;
let release: () => void, gate: Promise<void>, client: QueryClient;
function Probe() {
  const { data } = useSlideDefinitions("chapter-1");
  return <output aria-label="numbering">{data?.numberingStale ? "stale" : "fresh"}</output>;
}
function pointer() {
  const meetingDate = "2026-10-14", chapterId = "chapter-1";
  const storageKey = `ppt-generation:${chapterId}:${meetingDate}`;
  localStorage.setItem(storageKey, JSON.stringify({ chapterId, meetingDate, jobId: id, statusUrl, downloadUrl }));
}
beforeEach(() => {
  localStorage.clear(); vi.mocked(toast.success).mockClear(); vi.mocked(toast.error).mockClear();
  reads = posts = patches = 0; generated = fail = false;
  gate = new Promise<void>(done => { release = done; });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("slide-definitions?")) {
      reads++; if (generated) await gate;
      if (generated && fail) throw new Error("private secret backend failure");
      return Response.json({ data: [], numberingStale: !generated });
    }
    if (url.endsWith("/meeting-builds")) return Response.json({ canManage: true, data: [{ id: "new-build", meetingDate: "2026-10-14", status: "BUILDING", startedAt: "2026-10-15T11:00:00Z" }] });
    if (init?.method === "PATCH") { patches++; return Response.json({ data: {} }); }
    if (url === statusUrl) { generated = true; return Response.json(ready); }
    if (init?.method === "POST") { posts++; generated = true; return Response.json({ ...ready, deduplicated: false }, { status: 202 }); }
    if (url.endsWith("ppt-draft")) return Response.json({ payload: { slides: {}, enabled: {} }, revision: 1 });
    return Response.json({ data: [], slides: [], members: [] });
  });
});
afterEach(() => { release(); client.clear(); vi.restoreAllMocks(); });
function page() { return <QueryClientProvider client={client}><Probe /><MeetingBuildPanel chapterId="chapter-1" /></QueryClientProvider>; }
it.each(["explicit", "resume"])("MeetingBuildPanel %s awaits chapter reads before completion", async flow => {
  if (flow === "resume") pointer();
  render(page());
  if (flow === "explicit") {
    await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("stale"));
    fireEvent.click(await screen.findByRole("button", { name: "Generate deck" }));
  }
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  await waitFor(() => expect(reads).toBe(2));
  expect(toast.success).not.toHaveBeenCalled();
  expect(patches).toBe(0);
  await act(async () => release());
  await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("fresh"));
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
  await waitFor(() => expect(patches).toBe(flow === "explicit" ? 1 : 0));
});
it.each(["explicit", "resume"])("MeetingBuildPanel %s retains READY on sanitized read failure", async flow => {
  fail = true;
  if (flow === "resume") pointer();
  render(page());
  if (flow === "explicit") fireEvent.click(await screen.findByRole("button", { name: "Generate deck" }));
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  await waitFor(() => expect(reads).toBe(2));
  await act(async () => release());
  if (flow === "resume") {
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("PPT is ready, but slide numbering could not be refreshed."));
    expect(screen.getByRole("alert")).not.toHaveTextContent(/private|secret/);
  } else await waitFor(() => expect(toast.error).toHaveBeenCalledWith("PPT is ready, but slide numbering could not be refreshed. Reload Slide Manager to try again."));
  expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", downloadUrl);
  expect(toast.success).not.toHaveBeenCalled();
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
});


// Preserve the original assertions; additionally exercise production cache defaults.
vi.mock("next-auth/react", () => ({ SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: "authenticated", data: { user: { id: "admin", role: "SUPER_ADMIN", permissionRevision: "allowed" } } }) }));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
import { Providers } from "@/app/providers";
import { cleanup } from "@testing-library/react";
it.each(["explicit", "resume"])("actual Providers MeetingBuildPanel %s awaits reads; resume never advances build", async flow => {
  if (flow === "resume") pointer();
  render(<Providers><Probe /><MeetingBuildPanel chapterId="chapter-1" /></Providers>);
  if (flow === "explicit") {
    await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("stale"));
    fireEvent.click(await screen.findByRole("button", { name: "Generate deck" }));
  }
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  await waitFor(() => expect(reads).toBe(2));
  expect(toast.success).not.toHaveBeenCalled();
  await act(async () => release());
  await waitFor(() => expect(screen.getByLabelText("numbering")).toHaveTextContent("fresh"));
  expect(posts).toBe(flow === "explicit" ? 1 : 0);
  await waitFor(() => expect(patches).toBe(flow === "explicit" ? 1 : 0));
  cleanup();
});
