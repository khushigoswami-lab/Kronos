import { createContext, useContext, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";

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

// Radix Select needs pointer APIs jsdom lacks; a context-backed stub keeps the
// dialog's value/onValueChange wiring observable.
const SelectContext = createContext<{ value?: string; onValueChange?: (value: string) => void }>({});
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: {
    value?: string; onValueChange?: (value: string) => void; children: ReactNode;
  }) => (
    <SelectContext.Provider value={{ value, onValueChange }}>
      <div data-testid="deck-type-select" data-value={value}>{children}</div>
    </SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode; id?: string }) => (
    <button type="button" {...props}>{children}</button>
  ),
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
    const ctx = useContext(SelectContext);
    return (
      <button type="button" role="option" aria-selected={ctx.value === value} onClick={() => ctx.onValueChange?.(value)}>
        {children}
      </button>
    );
  },
}));

describe("PptDownloadHeaderButton", () => {
  it.each([false, undefined])("hides linked LT grants without live active membership: %s", (pptMemberActive) => {
    mockUseSession.mockReturnValue({ data: { user: {
      role: "LT_MEMBER", memberId: "member-1", chapterId: "chapter-1", pptMemberActive,
      allowedPages: ["/showrunner"], designations: ["showrunner"], planKeys: ["ppt"],
    } } });
    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("hides an LT claim for a different selected chapter", () => {
    mockUseSession.mockReturnValue({ data: { user: {
      role: "LT_MEMBER", memberId: "member-1", chapterId: "different", pptMemberActive: true,
      allowedPages: ["/showrunner"], planKeys: ["ppt"],
    } } });
    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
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

  it.each([["queued", "You're Next in Line"], ["rendering", "Building Your Slides"], ["packaging", "Saving Your File"]])("shows indeterminate %s work without invented percentages", (phase, headline) => {
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    mockUsePptAutoGenerate.mockReturnValue({
      generate: vi.fn(), isGenerating: true, progress: {
        phase, phaseLabel: phase, queuePosition: phase === "queued" ? 1 : null,
        startedAt: new Date(Date.now() - 65_100).toISOString(), slidesCount: 8,
        canResume: true,
      },
    });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    const dialog = screen.getByRole("dialog");
    const status = within(dialog).getByRole("status");
    expect(status).toHaveTextContent(headline);
    expect(dialog).toHaveTextContent("Elapsed 1:05");
    // loader-spec.md 3.2 Saving: "Checking the file and adding linked PowerPoint files. {N} slides."
    if (phase === "packaging") expect(dialog).toHaveTextContent("Checking the file and adding linked PowerPoint files. 8 slides.");
    expect(dialog).toHaveTextContent("Usually takes about 3 to 4 minutes.");
    expect(dialog.querySelector('[style*="%"]')).toBeNull();
    expect(dialog.textContent).not.toMatch(/\d+\s*%|time (?:left|remaining)/i);
    expect(within(dialog).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it.each(["network", "queue", "terminal"])("shows a safe %s error and lets the user retry then close", async (failure) => {
    const actual = await vi.importActual<typeof import("@/hooks/usePptAutoGenerate")>("@/hooks/usePptAutoGenerate");
    mockUsePptAutoGenerate.mockImplementation(actual.usePptAutoGenerate);
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    const jobId = "11111111-1111-4111-8111-111111111111";
    const ready = {
      jobId, chapterId: "chapter-1", status: "READY", phase: "ready", queuePosition: null,
      slidesCount: 1, slideKeys: ["one"], filename: "meeting.zip", artifactSize: 1024,
      etag: '"ready"', createdAt: "2026-10-10T04:00:00Z", startedAt: "2026-10-10T04:00:01Z",
      completedAt: "2026-10-10T04:00:02Z", expiresAt: "2026-10-11T04:00:02Z",
      error: null, deduplicated: false, statusUrl: `/api/ppt/jobs/${jobId}?chapterId=chapter-1`,
      downloadUrl: `/api/ppt/jobs/${jobId}/download?chapterId=chapter-1`,
    };
    let submissions = 0;
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (url !== "/api/ppt/auto-generate") return new Response("{}", { status: 200 });
      submissions++;
      if (submissions === 1) {
        if (failure === "network") throw new TypeError("Failed to fetch private backend detail");
        if (failure === "queue") return new Response("private backend detail", { status: 429, headers: { "Retry-After": "7" } });
        return new Response(JSON.stringify({
          ...ready, status: "FAILED", phase: "failed", slidesCount: null, slideKeys: [],
          filename: null, artifactSize: null, etag: null, expiresAt: null,
          error: { code: "ASSET_VALIDATION_FAILED", message: "private backend detail /srv/assets secret=test-only", diagnosticId: "22222222-2222-4222-8222-222222222222" },
        }), { status: 202 });
      }
      return new Response(JSON.stringify(ready), { status: 202 });
    });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.click(screen.getByRole("button", { name: /Download Deck \(ZIP\)/i }));
    const dialog = screen.getByRole("dialog");
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(failure === "queue" ? "Try again in 7 seconds" : failure === "network" ? "Unable to reach" : "Some photos or files for this deck are missing or unreadable.");
    if (failure === "terminal") {
      expect(alert).toHaveTextContent("Check the warnings on the slides that use photos or videos, then Try Again.");
      expect(alert).toHaveTextContent("Reference: 22222222. Quote this if you ask for help.");
    }
    expect(alert).not.toHaveTextContent(/private backend|\/srv\/|secret=/);
    if (failure === "queue") {
      const retry = within(dialog).getByRole("button", { name: "Try Again" });
      expect(retry).toBeDisabled();
      fireEvent.click(retry);
      expect(submissions).toBe(1);
      // Let the real component timer observe an expired server deadline;
      // the full matrix checks the exact 6999ms/7000ms boundary with fake timers.
      vi.spyOn(Date, "now").mockReturnValue(Date.now() + 7_000);
      await waitFor(() => expect(retry).toBeEnabled(), { timeout: 2_000 });
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Try Again" }));
    expect(await within(dialog).findByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "meeting.zip");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(dialog.querySelectorAll("a[download]")).toHaveLength(1);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the real stage and a running elapsed time, never a percentage", () => {
      mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
      mockUsePptAutoGenerate.mockReturnValue({
        generate: vi.fn(), isGenerating: true, progress: { phase: "rendering", phaseLabel: "Rendering", startedAt: new Date(Date.now() - 65_100).toISOString() },
      });
      render(<PptDownloadHeaderButton />);
      fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByRole("status")).toHaveTextContent("Building Your Slides");
      expect(dialog).toHaveTextContent("Elapsed 1:05");
      expect(dialog.textContent).not.toMatch(/\d+\s*%/);
  });

  it("resumes the scoped meeting date and lets a running dialog close", async () => {
    const resume = vi.fn().mockResolvedValue(null);
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    mockUsePptAutoGenerate.mockReturnValue({ generate: vi.fn(), resume, isGenerating: true, progress: { phase: "rendering", phaseLabel: "Rendering" } });
    render(<PptDownloadHeaderButton />);
    await waitFor(() => expect(resume).toHaveBeenCalledWith(expect.objectContaining({ chapterId: "chapter-1", meetingDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })));
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    expect(screen.getAllByRole("button", { name: "Close" }).at(-1)).toBeEnabled();
    expect(screen.getByRole("dialog")).toHaveTextContent("on this computer");
  });

  it("labels the download as a ZIP and never promises a .pptx file", () => {
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/\.pptx/i);
  });

  it("sends the Presentation Type with the generate request, including the default", async () => {
    const generate = vi.fn().mockResolvedValue({});
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    mockUsePptAutoGenerate.mockReturnValue({
      generate, isGenerating: false, progress: { phase: "idle", phaseLabel: "" },
    });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({ chapterId: "chapter-1", deckType: "DEFAULT_MEETING_SEQUENCE" }),
    );

    fireEvent.click(screen.getByRole("option", { name: "Welcome PPT" }));
    fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({ chapterId: "chapter-1", deckType: "WELCOME" }),
    );
  });

  it("puts the chosen Presentation Type in the network request body", async () => {
    const actual = await vi.importActual<typeof import("@/hooks/usePptAutoGenerate")>("@/hooks/usePptAutoGenerate");
    mockUsePptAutoGenerate.mockImplementation(actual.usePptAutoGenerate);
    mockUseSession.mockReturnValue({ data: { user: { role: "SUPER_ADMIN", planKeys: ["ppt"] } } });
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (url === "/api/ppt/auto-generate") return new Response("{}", { status: 429 });
      return new Response("{}", { status: 200 });
    });
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.click(screen.getByRole("option", { name: "Intro PPT" }));
    fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    await within(screen.getByRole("dialog")).findByRole("alert");
    const post = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/ppt/auto-generate");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ chapterId: "chapter-1", deckType: "INTRO" });
  });

  it("keeps the completed dialog open with warnings and one explicit native Download Deck ZIP link", async () => {
    const actual = await vi.importActual<typeof import("@/hooks/usePptAutoGenerate")>("@/hooks/usePptAutoGenerate");
    mockUsePptAutoGenerate.mockImplementation(actual.usePptAutoGenerate);
    mockUseSession.mockReturnValue({ data: { user: {
      role: "LT_MEMBER", memberId: "member-1", chapterId: "chapter-1", pptMemberActive: true, designations: ["showrunner"], planKeys: ["ppt"],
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

  it("K1.2 SC2: renders for a Showrunner (the server allows ppt.generate for them)", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          memberId: "member-1", chapterId: "chapter-1", pptMemberActive: true,
          designations: ["showrunner"],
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

  it("K1.2 SC2: renders for a Chapter Admin", () => {
    mockUseSession.mockReturnValue({
      data: { user: { role: "CHAPTER_ADMIN", designations: [], planKeys: ["ppt"] } },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.getByTitle("Download Chapter Meeting PPT")).toBeInTheDocument();
  });

  it("K1.2 SC2: renders for an LT member granted the /showrunner page", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          memberId: "member-1", chapterId: "chapter-1", pptMemberActive: true,
          designations: [],
          allowedPages: ["/showrunner"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.getByTitle("Download Chapter Meeting PPT")).toBeInTheDocument();
  });

  it("K1.2 SC1: hides for an LT member without generate rights (President/VP only)", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          memberId: "member-1", chapterId: "chapter-1", pptMemberActive: true,
          designations: ["president", "vice-president"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("K1.2 SC1: hides for an LT member with no designations at all", () => {
    mockUseSession.mockReturnValue({
      data: { user: { role: "LT_MEMBER", memberId: "member-1", chapterId: "chapter-1", pptMemberActive: true, designations: [], planKeys: ["ppt"] } },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("K1.2: hides for a Showrunner account with no linked member (server grants it no write rights)", () => {
    mockUseSession.mockReturnValue({
      data: { user: { role: "LT_MEMBER", memberId: null, designations: ["showrunner"], planKeys: ["ppt"] } },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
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
