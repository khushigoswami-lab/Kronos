import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GenerateDeckPanel } from "../GenerateDeckPanel";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";
import { MeetingBuildPanel } from "@/components/showrunner/MeetingBuildPanel";
import PPTBuilderPage from "@/app/(dashboard)/[chapterSlug]/ppt-builder/page";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import { createPptBuilderJobPointer, persistPptBuilderJobPointer } from "@/hooks/usePptBuilderJobResume";

const fixtures = vi.hoisted(() => ({
  chapterId: "chapter-1",
  members: { data: [] }, sequences: [], presets: [],
  builds: { data: [{ id: "build", status: "BUILDING", meetingDate: "2026-10-21" }], canManage: true },
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "test" }), usePathname: () => "/test/showrunner" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: fixtures.chapterId }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: fixtures.members, refetch: vi.fn() }) }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: fixtures.sequences }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: fixtures.presets }) }));
vi.mock("@/hooks/useShowrunner", () => ({
  useMeetingBuilds: () => ({ data: fixtures.builds, isLoading: false, isError: false }),
  useStartMeetingBuild: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useAdvanceMeetingBuild: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const id = "11111111-1111-4111-8111-111111111111";
const statusUrl = `/api/ppt/jobs/${id}?chapterId=chapter-1`;
const downloadUrl = `/api/ppt/jobs/${id}/download?chapterId=chapter-1`;
function status(state: "RUNNING" | "READY", start: number) {
  return {
    jobId: id, chapterId: "chapter-1", status: state, phase: state === "RUNNING" ? "rendering" : "ready",
    queuePosition: null, slidesCount: state === "READY" ? 1 : null, slideKeys: state === "READY" ? ["one"] : [],
    filename: state === "READY" ? "meeting.zip" : null, artifactSize: state === "READY" ? 1024 : null,
    etag: state === "READY" ? '"ready"' : null, createdAt: new Date(start).toISOString(), startedAt: new Date(start).toISOString(),
    completedAt: state === "READY" ? new Date(start + 42_000).toISOString() : null,
    expiresAt: state === "READY" ? new Date(Date.now() + 86_400_000).toISOString() : null,
    error: null, statusUrl, downloadUrl,
  };
}
beforeEach(() => { localStorage.clear(); fixtures.chapterId = "chapter-1"; });
afterEach(() => vi.restoreAllMocks());

describe.each(["Slide Manager / Showrunner Generate", "Header", "Meeting Build", "Builder auto", "Builder manual"])("K5 resume integration: %s", (surface) => {
  it("finds the running job on return, then shows one ready download without another POST", async () => {
    const startedAtMs = Date.now() - 65_100;
    const meetingDate = surface === "Meeting Build" ? "2026-10-21" : defaultMeetingDate(new Date());
    let key = `ppt-generation:chapter-1:${meetingDate}`;
    if (surface.startsWith("Builder")) {
      const pointer = createPptBuilderJobPointer("chapter-1", meetingDate, surface.endsWith("manual") ? "manual" : "auto");
      persistPptBuilderJobPointer(pointer);
      key = pointer.storageKey;
    }
    localStorage.setItem(key, JSON.stringify({ jobId: id, chapterId: "chapter-1", meetingDate, statusUrl, downloadUrl }));
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url === statusUrl) return new Response(JSON.stringify(status("RUNNING", startedAtMs)), { status: 200 });
      return new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 });
    });
    const autoClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const component = surface === "Header" ? <PptDownloadHeaderButton />
      : surface === "Meeting Build" ? <MeetingBuildPanel chapterId="chapter-1" />
      : surface.startsWith("Builder") ? <PPTBuilderPage /> : <GenerateDeckPanel meetingDate={meetingDate} />;
    const first = render(component);
    if (surface === "Header") fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    await waitFor(() => expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Building Your Slides"));
    expect(screen.getByText(/Elapsed 1:0[5-9]/)).toBeInTheDocument();
    expect(screen.getAllByTestId("generate-status-line")).toHaveLength(1);
    first.unmount();
    expect(localStorage.getItem(key)).not.toBeNull();
    fetchSpy.mockImplementation(async (url) => {
      if (url === statusUrl) return new Response(JSON.stringify(status("READY", startedAtMs)), { status: 200 });
      return new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 });
    });
    await act(async () => { render(component); });
    if (surface === "Header") fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    await waitFor(() => expect(document.querySelectorAll("a[download]")).toHaveLength(1));
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Your Deck Is Ready");
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "meeting.zip");
    expect(autoClick).not.toHaveBeenCalled();
    expect(fetchSpy.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});

it("retries a failed resumed Meeting Build for its actual meeting date", async () => {
  const meetingDate = "2026-10-21";
  const start = Date.now() - 65_100;
  localStorage.setItem(`ppt-generation:chapter-1:${meetingDate}`, JSON.stringify({ jobId: id, chapterId: "chapter-1", meetingDate, statusUrl, downloadUrl }));
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (init?.method === "POST") return new Response(JSON.stringify({ ...status("READY", start), deduplicated: false }), { status: 202 });
    if (url === statusUrl) return new Response(JSON.stringify({ ...status("RUNNING", start), status: "FAILED", phase: "failed", completedAt: new Date().toISOString(), error: { code: "RENDER_FAILED", message: "private backend detail", diagnosticId: id } }), { status: 200 });
    throw new Error("Unexpected local test request");
  });
  render(<MeetingBuildPanel chapterId="chapter-1" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("We Couldn't Finish Your Deck");
  expect(screen.getByRole("alert")).not.toHaveTextContent("private backend detail");
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "meeting.zip");
  const posts = fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(posts).toHaveLength(1);
  expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({ chapterId: "chapter-1", meetingDate: "21 October 2026" });
});

it.each(["Header", "Meeting Build", "Builder"])("clears the previous chapter's %s view without removing its stored job", async (surface) => {
  const meetingDate = surface === "Meeting Build" ? "2026-10-21" : defaultMeetingDate(new Date());
  let key = `ppt-generation:chapter-1:${meetingDate}`;
  if (surface === "Builder") {
    const pointer = createPptBuilderJobPointer("chapter-1", meetingDate, "auto");
    persistPptBuilderJobPointer(pointer);
    key = pointer.storageKey;
  }
  localStorage.setItem(key, JSON.stringify({ jobId: id, chapterId: "chapter-1", meetingDate, statusUrl, downloadUrl }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => new Response(JSON.stringify(
    url === statusUrl ? status("READY", Date.now() - 65_100) : { data: [], slides: [], members: [] },
  ), { status: 200 }));
  const makeComponent = () => surface === "Header" ? <PptDownloadHeaderButton /> : surface === "Builder" ? <PPTBuilderPage /> : <MeetingBuildPanel chapterId={fixtures.chapterId} />;
  const { rerender } = render(makeComponent());
  if (surface === "Header") fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
  await waitFor(() => expect(document.querySelectorAll("a[download]")).toHaveLength(1));
  fixtures.chapterId = "chapter-2";
  rerender(makeComponent());
  if (surface === "Builder") await screen.findByRole("button", { name: "Auto Generate PPT" });
  await waitFor(() => expect(document.querySelectorAll("a[download]")).toHaveLength(0));
  expect(localStorage.getItem(key)).not.toBeNull();
});
