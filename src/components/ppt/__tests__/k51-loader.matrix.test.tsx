import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GenerateDeckPanel } from "../GenerateDeckPanel";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";
import { MeetingBuildPanel } from "@/components/showrunner/MeetingBuildPanel";
import PPTBuilderPage from "@/app/(dashboard)/[chapterSlug]/ppt-builder/page";
import { applyTheme, assertLoaderContrast, contrastPairs, type Theme } from "./k51-matrix/theme";
import { browserDownload, chapterId, copy, job, now, resumeNote, retryJobId, seed, states, surfaces, unzip, urls, type Surface } from "./k51-matrix/fixtures";

const data = vi.hoisted(() => ({
  members: { data: [] }, sequences: [], presets: [],
  builds: { data: [{ id: "build", status: "BUILDING", meetingDate: "2026-10-21" }], canManage: true },
  advance: vi.fn().mockResolvedValue({}),
  role: "LT_MEMBER",
}));
// Only auth/navigation and unrelated data boundaries are mocked. Both generation
// hooks, storage/resume, parser, polling, screens, shared loader, retry are REAL.
// Active chapter Showrunner (chapter admin for manual), not SUPER_ADMIN;
// auth acceptance is outside K5.1.
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "qa-test" }), usePathname: () => "/qa-test/showrunner" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: {
  role: data.role, memberId: "member-test", chapterId: "chapter-1", pptMemberActive: true,
  designations: ["showrunner"], allowedPages: ["/showrunner"], planKeys: ["ppt"],
} } }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-1" }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: data.members, refetch: vi.fn() }) }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: data.sequences }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: data.presets }) }));
vi.mock("@/hooks/useShowrunner", () => ({
  useMeetingBuilds: () => ({ data: data.builds, isLoading: false, isError: false }),
  useStartMeetingBuild: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useAdvanceMeetingBuild: () => ({ isPending: false, mutateAsync: data.advance }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

async function flush() { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); }
function view(surface: Surface, meetingDate: string) {
  if (surface === "Header") return <PptDownloadHeaderButton />;
  if (surface === "Meeting Build") return <MeetingBuildPanel chapterId={chapterId} />;
  if (surface.startsWith("PPT Builder")) return <PPTBuilderPage />;
  return <GenerateDeckPanel meetingDate={meetingDate} />;
}
async function mount(surface: Surface, meetingDate: string) {
  const result = render(view(surface, meetingDate));
  await flush();
  if (surface === "Header") {
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    await flush();
  }
  if (surface.startsWith("PPT Builder")) {
    // Pointer restoration must mount the ACTUAL corresponding page branch.
    const mode = surface.endsWith("manual") ? "Manual Builder" : "Auto Generate";
    expect(screen.getByRole("button", { name: mode })).toHaveClass("bg-gray-900");
  }
  return result;
}
function loader() {
  let current = screen.getByTestId("generate-status-line").parentElement;
  while (current && !current.classList.contains("bg-card")) current = current.parentElement;
  expect(current, "screen must mount the shared progress card").not.toBeNull();
  return current!;
}
function assertState(state: typeof states[number], theme: Theme, elapsed = "1:05", externalDownload = false) {
  expect(screen.getAllByTestId("generate-status-line")).toHaveLength(1);
  expect(screen.getByTestId("generate-status-line").textContent).toBe(copy[state][0]);
  const card = loader();
  const failure = state === "Failed with Try Again" || state.startsWith("HTTP");
  // Compare ALL text in the card, including footer/helper/note/action. Repeated
  // or conflicting copy must fail; finding one matching descendant is insufficient.
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  const actual: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, " ").trim();
    if (text) actual.push(text);
  }
  const expected = [copy[state][0]] as string[];
  if (state !== "Ready" && !failure) expected.push("Elapsed", state === "Long-running" ? "5:26" : state === "Reconnecting" ? "1:06" : elapsed);
  expected.push(copy[state][1]);
  if (!failure && state !== "Ready") expected.push("Usually takes about 3 to 4 minutes.", resumeNote());
  if (failure) expected.push("Try Again");
  if (state === "Ready") {
    // Meeting Build deliberately owns its one Download/Review control outside
    // the loader. Still compare the entire card and require both helper lines.
    expect(card.querySelectorAll("a[download]")).toHaveLength(externalDownload ? 0 : 1);
    if (!externalDownload) expected.push("Download Deck (ZIP)");
    expected.push(unzip, browserDownload);
  }
  expect(actual.join(" ")).toBe(expected.join(" "));
  expect(card.textContent).not.toMatch(/\d+\s*%|minutes? left|seconds? left/i);
  expect(card.querySelector('[style*="%"]')).toBeNull();
  expect(card.querySelector("[aria-valuenow]")).toBeNull();
  assertLoaderContrast(card, theme);
  if (!failure) expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  localStorage.clear(); data.advance.mockClear();
});
afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.restoreAllMocks();
  document.documentElement.classList.remove("light", "dark");
});
afterAll(() => console.info("K51 real CSS token contrast pairs:", Object.fromEntries(contrastPairs)));

describe.each(surfaces)("K5.1 %s", (surface) => {
  describe.each(["light", "dark"] as const)("%s theme", (theme) => {
    it.each(states)("%s: exact copy, real lifecycle, no fake percentage, token contrast", async (state) => {
      applyTheme(theme);
      data.role = surface === "PPT Builder manual" ? "CHAPTER_ADMIN" : "LT_MEMBER";
      const scope = seed(surface);
      const status = state === "Queued" ? "QUEUED" : state === "Packaging" ? "PACKAGING"
        : state === "Ready" ? "READY" : state === "Failed with Try Again" ? "FAILED" : "RUNNING";
      let polls = 0;
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const url = String(input);
        if (init?.method === "POST") {
          expect(url).toBe(surface === "PPT Builder manual" ? "/api/ppt/generate-bundle" : "/api/ppt/auto-generate");
          return new Response(JSON.stringify({ ...job("READY", retryJobId), deduplicated: false }), { status: 202 });
        }
        if (url === urls().statusUrl) {
          polls++;
          if (state === "Reconnecting" && polls === 2) throw new TypeError("synthetic offline network blip");
          if (state.startsWith("HTTP")) {
            const http = Number(state.slice(5));
            return new Response(JSON.stringify({ error: "private HTTP detail" }), { status: http, headers: { "Retry-After": "7" } });
          }
          const responseJob = job(status);
          if (state === "Long-running") responseJob.startedAt = new Date(now - 326_000).toISOString();
          return new Response(JSON.stringify(responseJob), { status: 200 });
        }
        // Unrelated reads used by the real pages (never hit a live server).
        expect(url).toMatch(/^\/api\/(?:ppt\/(?:slide-schemas|auto-generate)|chapters\/chapter-1\/(?:bni-fetch\/status|ppt-draft|slide-definitions))/);
        return new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 });
      });
      const autoClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const first = await mount(surface, scope.meetingDate);
      if (["HTTP 502", "HTTP 503", "HTTP 504"].includes(state)) {
        // A gateway blip is NOT a failed deck: exhaust the existing 12-poll
        // recovery budget before checking the terminal service-unavailable card.
        expect(loader()).toHaveTextContent("Reconnecting...");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        await act(async () => { await vi.advanceTimersByTimeAsync(70_000); });
      }
      if (state === "Reconnecting") {
        assertState("Building slides", theme);
        await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
        expect(polls).toBe(2); // genuine failed poll, not a prebuilt progress mock
      }
      if (state === "Resume") {
        assertState("Building slides", theme);
        expect(loader()).toHaveTextContent("Elapsed 1:05");
        first.unmount();
        expect(localStorage.getItem(scope.storageKey)).toBe(scope.stored);
        const oldPolls = polls;
        await mount(surface, scope.meetingDate);
        expect(polls).toBeGreaterThan(oldPolls);
        expect(loader()).toHaveTextContent("Elapsed 1:05");
      }
      assertState(state, theme, "1:05", surface === "Meeting Build");
      if (state === "HTTP 429") {
        const retry = screen.getByRole("button", { name: "Try Again" });
        expect(retry).toBeDisabled();
        fireEvent.click(retry);
        expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
        await act(async () => { await vi.advanceTimersByTimeAsync(6_999); });
        expect(retry).toBeDisabled();
        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(retry).toBeEnabled();
        fireEvent.click(retry);
        await flush();
        assertState("Ready", theme, "1:05", surface === "Meeting Build");
        expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
      }
      if (state !== "HTTP 429") expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
      if (state === "Reconnecting") {
        await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
        expect(polls).toBe(3);
        assertState("Building slides", theme, "1:07");
        expect(localStorage.getItem(scope.storageKey)).toBe(scope.stored);
      }
      if (state === "Failed with Try Again") {
        expect(screen.getByRole("alert")).not.toHaveTextContent("test-only private backend detail");
        expect(document.querySelectorAll("a[download]")).toHaveLength(0);
        fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
        await flush();
        assertState("Ready", theme, "1:05", surface === "Meeting Build");
        const posts = fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST");
        expect(posts).toHaveLength(1);
        const payload = JSON.parse(String(posts[0][1]?.body));
        expect(payload.chapterId).toBe(chapterId);
        if (surface === "PPT Builder manual") expect(payload).toMatchObject({ slides: {}, enabled: {} });
        else expect(payload.meetingDate).toBe("21 October 2026");
        expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", urls(retryJobId).downloadUrl);
        expect(JSON.parse(localStorage.getItem(scope.storageKey)!).jobId).toBe(retryJobId);
      }
      if (state === "Ready" || state === "Failed with Try Again" || state === "HTTP 429") {
        const link = screen.getByRole("link", { name: "Download Deck (ZIP)" });
        expect(link).toHaveAttribute("download", "meeting.zip");
        expect(document.querySelectorAll("a[download]")).toHaveLength(1);
      }
      expect(autoClick).not.toHaveBeenCalled();
    });
  });
});
