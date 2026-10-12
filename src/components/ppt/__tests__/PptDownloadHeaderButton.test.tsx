import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";
import type { ReactNode } from "react";

vi.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange, disabled }: { children: ReactNode; value: string; onValueChange: (value: string) => void; disabled?: boolean }) =>
    <select aria-label="Presentation Type" value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

const mockUseSession = vi.fn();
const mockUseChapterContext = vi.fn();
const mockUsePptAutoGenerate = vi.fn();

vi.mock("next-auth/react", () => ({
  useSession: () => mockUseSession(),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => mockUseChapterContext(),
}));

vi.mock("@/hooks/usePptAutoGenerate", () => ({
  usePptAutoGenerate: () => mockUsePptAutoGenerate(),
}));

describe("PptDownloadHeaderButton", () => {
  it("sends the selected deck type, handles rejection, and displays the safe header failure", async () => {
    const actual = await vi.importActual<typeof import("@/hooks/usePptAutoGenerate")>("@/hooks/usePptAutoGenerate");
    mockUsePptAutoGenerate.mockImplementation(actual.usePptAutoGenerate);
    mockUseSession.mockReturnValue({ data: { user: { role: "LT_MEMBER", planKeys: ["ppt"], designations: ["president"] } } });
    const fetchSpy = vi.mocked(fetch).mockImplementation(async (url) => url === "/api/ppt/auto-generate"
      ? new Response(JSON.stringify({ error: "Traceback /private/file" }), { status: 507 })
      : new Response(JSON.stringify({}), { status: 200 }));
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.change(screen.getByRole("combobox", { name: "Presentation Type" }), { target: { value: "WELCOME" } });
    fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The server is short of storage space.");
    expect(screen.queryByText(/Traceback/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
    const call = fetchSpy.mock.calls.find(([url]) => url === "/api/ppt/auto-generate")!;
    expect(JSON.parse(String(call[1]?.body)).deckType).toBe("WELCOME");
  });

  it("shows the keep-open promise while generating and allows Close without canceling", async () => {
    mockUseSession.mockReturnValue({ data: { user: { role: "LT_MEMBER", planKeys: ["ppt"], designations: ["president"] } } });
    mockUsePptAutoGenerate.mockReturnValue({ generate: vi.fn(), isGenerating: true, progress: { phase: "rendering", phaseLabel: "Rendering" } });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    expect(screen.getByText("Keep this window open until the deck is ready.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Close" }).every((button) => !button.hasAttribute("disabled"))).toBe(true);
    await screen.findByText(/Report Month: Sep 2026/);
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      lastFetchByType: { SLIPS_AUDIT: { completedAt: "2026-10-09T10:00:00Z", reportMonth: "Sep 2026", success: true } },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    mockUseChapterContext.mockReturnValue({
      selectedChapterId: "chapter-1",
    });
    mockUsePptAutoGenerate.mockReturnValue({
      generate: vi.fn(),
      isGenerating: false,
      progress: { phase: "idle", phaseLabel: "" },
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("keeps the completed dialog open with warnings and one explicit native Download ZIP link", async () => {
    const actual = await vi.importActual<typeof import("@/hooks/usePptAutoGenerate")>("@/hooks/usePptAutoGenerate");
    mockUsePptAutoGenerate.mockImplementation(actual.usePptAutoGenerate);
    mockUseSession.mockReturnValue({ data: { user: {
      role: "LT_MEMBER", designations: ["president"], planKeys: ["ppt"],
    } } });
    const jobId = "11111111-1111-4111-8111-111111111111";
    const downloadUrl = `/api/ppt/jobs/${jobId}/download?chapterId=chapter-1`;
    const fetchSpy = vi.mocked(fetch);
    fetchSpy.mockImplementation(async (url) => {
      if (url === "/api/ppt/auto-generate") {
        return new Response(JSON.stringify({
          jobId, chapterId: "chapter-1", status: "READY", phase: "ready", queuePosition: null,
          slidesCount: 2, slideKeys: ["one", "two"], filename: "meeting.zip", artifactSize: 1024,
          etag: '"ready"', createdAt: "2026-10-10T04:00:00Z", startedAt: "2026-10-10T04:00:01Z",
          completedAt: "2026-10-10T04:00:02Z", expiresAt: "2026-10-11T04:00:02Z",
          error: null, deduplicated: false, statusUrl: `/api/ppt/jobs/${jobId}?chapterId=chapter-1`, downloadUrl,
          warnings: [{ code: "SLIDE_OMITTED", slideKey: "broken", label: "Test Broken Slide", reason: "Its layout is missing." }],
        }), { status: 202, headers: { "Content-Type": "application/json" } });
      }
      if (url === "/api/chapters/chapter-1/bni-fetch/status") {
        return new Response(JSON.stringify({ lastFetchByType: { SLIPS_AUDIT: {
          completedAt: "2026-10-09T10:00:00Z", reportMonth: "Sep 2026", success: true,
        } } }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`Unexpected request: ${String(url)}`);
    });
    const autoClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.click(screen.getByRole("button", { name: /Download Deck \(ZIP\)/i }));

    const dialog = screen.getByRole("dialog");
    const link = await within(dialog).findByRole("link", { name: "Download Deck (ZIP)" });
    expect(autoClick).not.toHaveBeenCalled();
    expect(within(dialog).getAllByRole("link", { name: "Download Deck (ZIP)" })).toHaveLength(1);
    expect(dialog.querySelectorAll("a[download]")).toHaveLength(1);
    expect(link).toHaveAttribute("href", downloadUrl);
    expect(link).toHaveAttribute("download", "meeting.zip");
    expect(within(dialog).getByText("Test Broken Slide")).toBeInTheDocument();
    expect(within(dialog).getByText(/Its layout is missing\./)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByText(/Report Month: Sep 2026/)).toBeInTheDocument());
    // Observe the app's click handling before stopping unsupported jsdom navigation.
    let appPreventedDownload: boolean | undefined;
    document.addEventListener("click", (event) => {
      appPreventedDownload = event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    fireEvent.click(link);
    expect(appPreventedDownload).toBe(false);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(fetchSpy.mock.calls.filter(([url]) => url === "/api/ppt/auto-generate")).toHaveLength(1);
    expect(fetchSpy.mock.calls.some(([url]) => url === downloadUrl)).toBe(false);
  });

  it("does not render when chapter lacks ppt plan", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["president"],
          planKeys: ["traffic-lights"], // no 'ppt'
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("does not render for Showrunner-only user even if ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["showrunner"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("renders and opens modal for President when ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["president"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    const button = screen.getByTitle("Download Chapter Meeting PPT");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByText("Download Meeting Presentation")).toBeInTheDocument();
  });

  it("renders for Super Admin when ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "SUPER_ADMIN",
          designations: [],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.getByTitle("Download Chapter Meeting PPT")).toBeInTheDocument();
  });
});
