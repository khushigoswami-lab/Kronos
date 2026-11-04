import { createContext, StrictMode, useContext, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  chapterId: "chapter-7" as string | null,
  success: vi.fn(),
  error: vi.fn(),
  sequences: [] as Array<{
    id: string;
    name: string;
    deckType: string;
    isDefault: boolean;
    orderedSlideDefinitionIds: string[];
  }>,
  themePresets: [] as Array<{ id: string; name: string; isActive: boolean; updatedAt: string }>,
}));

vi.mock("sonner", () => ({ toast: mocks }));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: mocks.chapterId }),
}));

vi.mock("@/hooks/usePptSequences", () => ({
  usePptSequences: () => ({
    sequences: mocks.sequences,
    defaultSequence: mocks.sequences.find((sequence) => sequence.isDefault) ?? null,
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/hooks/useThemePresets", () => ({
  useThemePresets: () => ({
    presets: mocks.themePresets,
    activePreset: mocks.themePresets.find((preset) => preset.isActive) ?? null,
    isLoading: false,
    error: null,
  }),
}));

// Radix Select needs pointer APIs jsdom lacks; a context-backed stub keeps the
// panel's value/onValueChange/disabled wiring observable.
const SelectContext = createContext<{
  value?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
}>({});
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    disabled,
    children,
  }: {
    value?: string;
    onValueChange?: (value: string) => void;
    disabled?: boolean;
    children: ReactNode;
  }) => (
    <SelectContext.Provider value={{ value, onValueChange, disabled }}>
      <div data-testid="deck-select" data-value={value}>{children}</div>
    </SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode; id?: string }) => {
    const ctx = useContext(SelectContext);
    return <button type="button" disabled={ctx.disabled} {...props}>{children}</button>;
  },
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

import { GenerateDeckPanel } from "./GenerateDeckPanel";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function storedReadyPointer() {
  const { jobId, chapterId, statusUrl, downloadUrl } = readyAdmission();
  localStorage.setItem("ppt-generation:chapter-7:2026-08-26", JSON.stringify({
    jobId, chapterId, statusUrl, downloadUrl, meetingDate: "2026-08-26",
  }));
}

function readyStatus() {
  const { deduplicated, ...status } = readyAdmission();
  void deduplicated; // Status responses omit the admission-only field.
  return status;
}

describe("resumed completion lifecycle", () => {
  it.each([false, true])("awaits read completion before feedback and calls business completion only for an explicit submission (resume: %s)", async resume => {
    if (resume) storedReadyPointer();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const onReady = vi.fn(() => pending);
    const onGenerated = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(resume ? readyStatus() : readyAdmission(), { status: resume ? 200 : 202 }));
    render(<StrictMode><GenerateDeckPanel meetingDate="2026-08-26" onReady={onReady} onGenerated={onGenerated} /></StrictMode>);
    if (!resume) fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(onGenerated).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    await act(async () => { release(); });
    await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(1));
    expect(onGenerated).toHaveBeenCalledTimes(resume ? 0 : 1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("does not call onReady when there is no stored job", async () => {
    const onReady = vi.fn();
    render(<GenerateDeckPanel meetingDate="2026-08-26" onReady={onReady} />);
    await act(async () => {});
    expect(onReady).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("resumes READY once under StrictMode, awaits refetch, and never submits or clicks the download", async () => {
    storedReadyPointer();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const onReady = vi.fn(() => pending);
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(readyStatus()));
    render(<StrictMode><GenerateDeckPanel meetingDate="2026-08-26" onReady={onReady} /></StrictMode>);
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(mocks.success).not.toHaveBeenCalled();
    await act(async () => { release(); });
    await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(1));
    expect(fetcher.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it.each([false, true])("sanitizes a refetch rejection and never announces success (resume: %s)", async resume => {
    if (resume) storedReadyPointer();
    const onReady = vi.fn().mockRejectedValue(new Error("private-response /private/file token=fixture-private"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(resume ? readyStatus() : readyAdmission(), { status: resume ? 200 : 202 }));
    render(<GenerateDeckPanel meetingDate="2026-08-26" onReady={onReady} />);
    if (!resume) fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(mocks.error.mock.calls[0][0]).toMatch(/numbering.*refresh/i);
    expect(mocks.error.mock.calls[0][0]).not.toMatch(/private|token=/);
    expect(mocks.success).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
  });

  it.each(["chapter", "date", "unmount"])("ignores a late resumed READY after %s cleanup", async change => {
    storedReadyPointer();
    let release!: (response: Response) => void;
    let signal: AbortSignal | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      signal = init?.signal as AbortSignal;
      return new Promise(resolve => { release = resolve; });
    });
    const oldCallback = vi.fn(); const newCallback = vi.fn();
    const view = render(<GenerateDeckPanel meetingDate="2026-08-26" onReady={oldCallback} />);
    await waitFor(() => expect(signal).toBeDefined());
    if (change === "unmount") view.unmount();
    else {
      if (change === "chapter") mocks.chapterId = "other";
      view.rerender(<GenerateDeckPanel meetingDate={change === "date" ? "2026-09-02" : "2026-08-26"} onReady={newCallback} />);
    }
    expect(signal!.aborted).toBe(true);
    await act(async () => { release(Response.json(readyAdmission())); });
    expect(oldCallback).not.toHaveBeenCalled(); expect(newCallback).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled(); expect(mocks.error).not.toHaveBeenCalled();
    expect(localStorage.getItem("ppt-generation:chapter-7:2026-08-26")).not.toBeNull();
  });

  it.each(["chapter", "date", "unmount"])("suppresses completion feedback after %s while the resumed refetch is pending", async change => {
    storedReadyPointer();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(readyStatus()));
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const onReady = vi.fn(() => pending);
    const view = render(<GenerateDeckPanel meetingDate="2026-08-26" onReady={onReady} />);
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    if (change === "unmount") view.unmount();
    else {
      if (change === "chapter") mocks.chapterId = "other";
      view.rerender(<GenerateDeckPanel meetingDate={change === "date" ? "2026-09-02" : "2026-08-26"} onReady={onReady} />);
    }
    await act(async () => { release(); });
    expect(mocks.success).not.toHaveBeenCalled(); expect(mocks.error).not.toHaveBeenCalled();
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});

it("retains a ready job when the unlocked date is transiently cleared", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), { status: 202 }));
  render(<GenerateDeckPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  const key = Object.keys(localStorage).find((key) => key.startsWith("ppt-generation:"))!;
  const stored = localStorage.getItem(key);
  const dateLine = screen.getByTestId("deck-meeting-date-line");
  const dateArea = dateLine.parentElement!;
  fireEvent.click(dateArea.querySelector('span[role="button"]')!);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).toBeNull());
  expect(localStorage.getItem(key)).toBe(stored);
});

function readyAdmission() {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-7",
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 4,
    slideKeys: ["one", "two", "three", "four"],
    filename: "meeting.zip",
    artifactSize: 1024,
    etag: '"ready"',
    createdAt: "2026-08-26T10:00:00Z",
    startedAt: "2026-08-26T10:00:01Z",
    completedAt: "2026-08-26T10:00:02Z",
    expiresAt: "2026-08-27T10:00:02Z",
    error: null,
    deduplicated: false,
    statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter-7`,
    downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-7`,
  };
}

beforeEach(() => {
  localStorage.clear();
  mocks.chapterId = "chapter-7";
  mocks.success.mockReset();
  mocks.error.mockReset();
  mocks.sequences = [];
  mocks.themePresets = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

it("retains and resumes a ready pointer after deselecting and reselecting the chapter", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const { deduplicated, ...status } = readyAdmission();
    return new Response(JSON.stringify(init?.method === "POST" ? { ...status, deduplicated } : status), { status: init?.method === "POST" ? 202 : 200 });
  });
  const { rerender } = render(<GenerateDeckPanel meetingDate="2026-08-26" />);
  fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  const key = "ppt-generation:chapter-7:2026-08-26";
  const stored = localStorage.getItem(key);
  expect(stored).not.toBeNull();
  mocks.chapterId = null;
  rerender(<GenerateDeckPanel meetingDate="2026-08-26" />);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).toBeNull());
  expect(localStorage.getItem(key)).toBe(stored);
  mocks.chapterId = "chapter-7";
  rerender(<GenerateDeckPanel meetingDate="2026-08-26" />);
  await screen.findByRole("link", { name: "Download Deck (ZIP)" });
  expect(localStorage.getItem(key)).toBe(stored);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("GenerateDeckPanel", () => {
  it.each(["COMPUTED", "RT_LOCK"])("displays the real %s resolver cutoff through the job parser", async (source) => {
    const { resolveDeckCutoff } = await import("@/app/api/ppt/auto-generate/cutoff");
    const receipt = { v: 1, payloadHash: "fixture", result: { success: true } };
    const resolved = await resolveDeckCutoff({ meetingDate: "2027-01-01" }, {
      id: "chapter-7", meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
    }, { bniFetchJob: { findMany: vi.fn().mockResolvedValue(source === "RT_LOCK" ? [{
      id: "fixture-lock", chapterId: "chapter-7", status: "COMPLETED", triggerType: "RT_LOCK",
      completedAt: new Date("2026-12-31T16:11:00Z"), resultData: {
        rtLock: { v: 1, meetingDate: "2027-01-01", role: "LOCK", seq: 1, slipsMeetingDate: "2027-01-01", slipsOutcome: "IMPORTED" },
        bniWorkerSubmissionReceipts: { PALMS: receipt, SLIPS_AUDIT: receipt },
      },
    }] : []) } } as never);
    expect(resolved.source).toBe(source);
    const cutoffDate = resolved.cutoff!.toISOString();
    expect(cutoffDate).toBe(source === "RT_LOCK" ? "2026-12-31T16:11:00.000Z" : "2026-12-31T16:00:00.000Z");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(), warnings: [{ code: "SLIDE_OMITTED", slideKey: "bad",
        label: "Test Broken Slide", reason: "The slide could not be built.",
        cutoffDate }],
    }), { status: 202 }));
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    const warning = await screen.findByRole("alert");
    expect(warning).toHaveTextContent("Test Broken Slide");
    expect(warning).toHaveTextContent(`Report cutoff: ${cutoffDate}`);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
  });

  it("does not label the selected meeting date as cutoff for legacy warnings", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(), warnings: [{ code: "SLIDE_OMITTED", slideKey: "bad",
        label: "Legacy Slide", reason: "The slide could not be built." }],
    }), { status: 202 }));
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    expect(await screen.findByRole("alert")).not.toHaveTextContent("Report cutoff:");
  });

  it("uses fixed public tenure text when an advisory contains private content", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(), warnings: [{ code: "MEMBERSHIP_TENURE_BLOCKED", slideKey: "weekly",
        label: "/private/shape.png", reason: "Private shape text /private/shape.png" }],
    }), { status: 202, headers: { "Content-Type": "application/json" } }));
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The membership tenure could not be shown because its area is occupied.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Private shape text");
    expect(screen.getByRole("alert")).not.toHaveTextContent("/private/");
  });
  it.each([
    'The membership tenure could not be shown because its area is occupied.',
    'The existing membership tenure does not match the current member tenure.',
  ])("keeps the present slide downloadable with the tenure advisory: %s", async (reason) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(), warnings: [{ code: "MEMBERSHIP_TENURE_BLOCKED", slideKey: "weekly",
        label: "Weekly Presentation", reason }],
    }), { status: 202, headers: { "Content-Type": "application/json" } }));
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(reason);
    expect(screen.getByRole("alert")).toHaveTextContent("Weekly Presentation");
    expect(screen.queryByText(/left out/i)).not.toBeInTheDocument();
  });
  it("shows indeterminate pending work in its actual dialog without a percentage bar", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url === "/api/ppt/auto-generate") return new Promise<Response>(() => {});
      return new Response("{}", { status: 200 });
    });
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Collecting Your Meeting Data");
    expect(dialog).toHaveTextContent("Elapsed 0:00");
    expect(dialog.querySelector('[style*="%"]')).toBeNull();
    expect(dialog).toHaveTextContent("Usually takes about 3 to 4 minutes.");
    expect(dialog.textContent).not.toMatch(/\d+\s*%|time (?:left|remaining)|estimated (?:time|completion)|\bETA\b/i);
    expect(within(dialog).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("keeps a network error visible inside the download dialog with retry and close", async () => {
    vi.stubEnv("NODE_ENV", "development");
    let submissions = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url !== "/api/ppt/auto-generate") return new Response("{}", { status: 200 });
      if (++submissions === 1) throw new TypeError("private backend detail");
      return new Response(JSON.stringify(readyAdmission()), { status: 202 });
    });
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    const dialog = await screen.findByRole("dialog");
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Unable to reach the PPT service");
    expect(alert).not.toHaveTextContent("private backend detail");
    fireEvent.click(within(dialog).getByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "meeting.zip");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("renders the date picker and an enabled generate button", () => {
    render(<GenerateDeckPanel />);
    const meetingDatePicker = screen.getByLabelText("Meeting date");
    expect(meetingDatePicker).toHaveAttribute("id", "generate-meeting-date");
    expect(meetingDatePicker).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: /auto generate ppt/i })).not.toBeDisabled();
  });

  it("defaults the date picker to next Wednesday", () => {
    const defaultIso = defaultMeetingDate(new Date());
    const [y, m, d] = defaultIso.split("-");
    const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const expected = `${d}-${month[parseInt(m, 10) - 1]}-${y}`;

    render(<GenerateDeckPanel />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("generates without downloading and exposes one native Download link without a second dialog", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));

    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    await waitFor(() => expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Ready"));
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
    const link = screen.getByRole("link", { name: "Download Deck (ZIP)" });
    expect(screen.getAllByRole("link", { name: "Download Deck (ZIP)" })).toHaveLength(1);
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("href", `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-7`);
    expect(link).toHaveAttribute("download", "meeting.zip");
    // Observe the app's click handling before stopping unsupported jsdom navigation.
    let appPreventedDownload: boolean | undefined;
    document.addEventListener("click", (event) => {
      appPreventedDownload = event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    fireEvent.click(link);
    expect(appPreventedDownload).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Download Deck (ZIP)" })).toHaveLength(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Ready");
    expect(screen.queryByText(/MB|ETA|left|received/i)).not.toBeInTheDocument();
    expect(mocks.success).toHaveBeenCalledWith("ZIP ready with 4 slides");
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toMatchObject({
      chapterId: "chapter-7",
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /auto generate ppt/i })).not.toBeDisabled(),
    );
  });

  it("keeps a durable champion page-cap advisory visible with the ready download", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(),
      warnings: [{
        code: "CHAMPION_PAGE_CAP_EXCEEDED",
        slideKey: "slide_37_champions",
        configuredCap: 1,
        requiredPages: 3,
      }],
    }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    }));

    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Champion recognition will include all 3 required pages; the chapter advisory limit is 1.",
    );
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
  });

  it("retains Slips Audit information while generating and does not reopen the status dialog at READY", async () => {
    vi.stubEnv("NODE_ENV", "development");
    let finishGeneration!: (response: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url === "/api/ppt/auto-generate") {
        return new Promise<Response>((resolve) => { finishGeneration = resolve; });
      }
      if (url === "/api/chapters/chapter-7/bni-fetch/status") {
        return new Response(JSON.stringify({ lastFetchByType: { SLIPS_AUDIT: {
          completedAt: "2026-10-09T10:00:00Z", reportMonth: "Sep 2026", success: true,
        } } }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`Unexpected request: ${String(url)}`);
    });
    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Report Month: Sep 2026/)).toBeInTheDocument();
    expect(within(dialog).getByText("Fetched")).toBeInTheDocument();
    expect(dialog.querySelectorAll("a[download]")).toHaveLength(0);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    finishGeneration(new Response(JSON.stringify(readyAdmission()), {
      status: 202, headers: { "Content-Type": "application/json" },
    }));
    await waitFor(() => expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Ready"));
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Download Deck (ZIP)" })).toHaveLength(1);
  });

  describe("saved deck picker", () => {
    const decks = [
      { id: "deck-weekly", name: "Weekly deck", deckType: "DEFAULT_MEETING_SEQUENCE", isDefault: true, orderedSlideDefinitionIds: ["a", "b", "c"] },
      { id: "deck-short", name: "Short deck", deckType: "DEFAULT_MEETING_SEQUENCE", isDefault: false, orderedSlideDefinitionIds: ["a"] },
    ];

    function mockReadyFetch() {
      return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    }

    it("is hidden when the chapter has no saved decks and leaves the deck choice to the server", async () => {
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.queryByTestId("deck-select")).not.toBeInTheDocument();
      expect(screen.queryByText("Saved deck")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("sequenceId");
    });

    it("K1.1: preselects Current slide order even when a default deck exists, and sends sequenceId null", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.getByText("Saved deck")).toBeInTheDocument();
      expect(screen.getByTestId("deck-select")).toHaveAttribute("data-value", "current");
      expect(screen.getByRole("option", { name: "Current slide order" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /Weekly deck/ })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBeNull();
    });

    it("K1.1 SC2: generates from the saved default deck when the user explicitly picks it", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(screen.getByRole("option", { name: /Weekly deck/ }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBe("deck-weekly");
    });

    it("generates from another saved deck when the user picks it", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(screen.getByRole("option", { name: /Short deck/ }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBe("deck-short");
    });

    it("sends sequenceId null for the current slide order option", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(screen.getByRole("option", { name: "Current slide order" }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBeNull();
    });

    it("selects the current slide order when no saved deck is the default", () => {
      mocks.sequences = decks.map((deck) => ({ ...deck, isDefault: false }));
      mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.getByTestId("deck-select")).toHaveAttribute("data-value", "current");
    });

    it("disables the picker while a deck is generating", async () => {
      mocks.sequences = decks;
      vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
      render(<GenerateDeckPanel />);

      const trigger = document.getElementById("generate-saved-deck");
      expect(trigger).not.toBeNull();
      expect(trigger).not.toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await waitFor(() => expect(document.getElementById("generate-saved-deck")).toBeDisabled());
    });
  });

  describe("theme picker", () => {
    const themes = [
      { id: "theme-lt19", name: "LT19", isActive: true, updatedAt: "2026-10-01T00:00:00.000Z" },
      { id: "theme-lt20", name: "LT20", isActive: false, updatedAt: "2026-10-02T00:00:00.000Z" },
    ];

    function mockReadyFetch() {
      return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    }

    function themeSelect(): HTMLElement {
      const select = screen.getAllByTestId("deck-select").find((el) => within(el).queryByText(/preview, does not switch/));
      if (!select) throw new Error("theme select not rendered");
      return select;
    }

    it("is hidden when the chapter has no other theme to preview", async () => {
      mocks.themePresets = [themes[0]];
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.queryByText("Theme")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("themePresetId");
    });

    it("defaults to the active theme and sends no themePresetId", async () => {
      mocks.themePresets = themes;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.getByText("Theme")).toBeInTheDocument();
      expect(themeSelect()).toHaveAttribute("data-value", "active");
      expect(within(themeSelect()).getByRole("option", { name: "Active theme (LT19)" })).toBeInTheDocument();
      expect(
        within(themeSelect()).getByRole("option", { name: "LT20 — preview, does not switch" }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("themePresetId");
    });

    it("sends the chosen theme as themePresetId", async () => {
      mocks.themePresets = themes;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(within(themeSelect()).getByRole("option", { name: /LT20/ }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).themePresetId).toBe("theme-lt20");
    });

    it("goes back to the active theme when the chosen one is no longer there", async () => {
      mocks.themePresets = themes;
      const fetchSpy = mockReadyFetch();
      const { rerender } = render(<GenerateDeckPanel />);

      fireEvent.click(within(themeSelect()).getByRole("option", { name: /LT20/ }));
      mocks.themePresets = [themes[0], { ...themes[1], id: "theme-lt21", name: "LT21" }];
      rerender(<GenerateDeckPanel />);
      expect(themeSelect()).toHaveAttribute("data-value", "active");

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("themePresetId");
    });

    it("labels the default with 'Current theme' when no named theme is active", () => {
      mocks.themePresets = [themes[1]];
      mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(within(themeSelect()).getByRole("option", { name: "Active theme (Current theme)" })).toBeInTheDocument();
    });

    it("works together with the saved deck picker", async () => {
      mocks.themePresets = themes;
      mocks.sequences = [
        { id: "deck-weekly", name: "Weekly deck", deckType: "DEFAULT_MEETING_SEQUENCE", isDefault: true, orderedSlideDefinitionIds: ["a"] },
      ];
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(within(themeSelect()).getByRole("option", { name: /LT20/ }));
      fireEvent.click(screen.getByRole("option", { name: /Weekly deck/ }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: "Download Deck (ZIP)" });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toMatchObject({
        sequenceId: "deck-weekly",
        themePresetId: "theme-lt20",
      });
    });

    it("disables the picker while a deck is generating", async () => {
      mocks.themePresets = themes;
      vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
      render(<GenerateDeckPanel />);

      expect(document.getElementById("generate-theme")).not.toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await waitFor(() => expect(document.getElementById("generate-theme")).toBeDisabled());
    });
  });
});

describe("PSAMPLE GenerateDeckPanel sample deck", () => {
  const SAMPLE_BUTTON = "Sample Deck (Placeholder Names)";
  const readyFetch = () => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
    status: 202,
    headers: { "Content-Type": "application/json" },
  }));
  const postBodies = (spy: ReturnType<typeof readyFetch>) => spy.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));

  it("PSAMPLE shows no sample button unless a page asks for it", () => {
    render(<GenerateDeckPanel />);
    expect(screen.queryByRole("button", { name: SAMPLE_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByTestId("sample-deck-help")).not.toBeInTheDocument();
  });

  it("PSAMPLE the sample button posts sample:true, offers the download and never calls business completion", async () => {
    const fetchSpy = readyFetch();
    const onGenerated = vi.fn();
    render(<GenerateDeckPanel showSampleDeck onGenerated={onGenerated} />);
    expect(screen.getByTestId("sample-deck-help")).toHaveTextContent("Fills Empty Roles With Fake Names. Roles With Holders Keep Their Real Names. Nothing Is Saved.");
    fireEvent.click(screen.getByRole("button", { name: SAMPLE_BUTTON }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(postBodies(fetchSpy)).toHaveLength(1);
    expect(postBodies(fetchSpy)[0].sample).toBe(true);
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it("PSAMPLE the normal button never sends sample, even when the sample button is shown", async () => {
    const fetchSpy = readyFetch();
    render(<GenerateDeckPanel showSampleDeck />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(postBodies(fetchSpy)[0]).not.toHaveProperty("sample");
  });

  it("PSAMPLE Try Again after a failed sample builds a sample again, never a real deck", async () => {
    let calls = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(readyAdmission()), { status: 202 });
    });
    render(<GenerateDeckPanel showSampleDeck />);
    fireEvent.click(screen.getByRole("button", { name: SAMPLE_BUTTON }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(postBodies(fetchSpy).map((body) => body.sample)).toEqual([true, true]);
  });
});
