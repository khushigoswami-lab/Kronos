import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

import { MeetingBuildPanel } from "./MeetingBuildPanel";
import {
  useAdvanceMeetingBuild,
  useMeetingBuilds,
  useStartMeetingBuild,
  type MeetingBuild,
} from "@/hooks/useShowrunner";
import { usePptAutoGenerate } from "@/hooks/usePptAutoGenerate";
import { toast } from "sonner";

vi.mock("@/hooks/useShowrunner", () => ({
  useMeetingBuilds: vi.fn(),
  useStartMeetingBuild: vi.fn(),
  useAdvanceMeetingBuild: vi.fn(),
}));

vi.mock("@/hooks/usePptAutoGenerate", () => ({
  usePptAutoGenerate: vi.fn(),
}));

vi.mock("@/components/ui/date-picker", () => ({
  DatePicker: ({
    value,
    onChange,
    placeholder = "Pick a date",
    disabled,
  }: {
    value?: string;
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
  }) => (
    <input
      aria-label={placeholder}
      value={value ?? ""}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const startMutateAsync = vi.fn();
const advanceMutateAsync = vi.fn();
const generate = vi.fn();

function makeBuild(
  status: MeetingBuild["status"],
  overrides: Partial<MeetingBuild> = {},
): MeetingBuild {
  return {
    id: "build-1",
    meetingDate: "2026-08-26",
    status,
    startedBy: null,
    startedAt: status === "PLANNED" ? null : "2026-08-19T06:30:00.000Z",
    readyBy: null,
    readyAt:
      status === "READY" || status === "REVIEWED"
        ? "2026-08-19T06:35:00.000Z"
        : null,
    reviewedBy: null,
    reviewedAt: status === "REVIEWED" ? "2026-08-19T06:40:00.000Z" : null,
    createdAt: "2026-08-19T06:00:00.000Z",
    updatedAt: "2026-08-19T06:00:00.000Z",
    ...overrides,
  };
}

function mockBuilds(status: MeetingBuild["status"]) {
  vi.mocked(useMeetingBuilds).mockReturnValue({
    data: { data: [makeBuild(status)], canManage: true, isPresident: false },
    isLoading: false,
    isError: false,
  } as never);
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mockBuilds("PLANNED");
  startMutateAsync.mockResolvedValue({ data: makeBuild("BUILDING") });
  vi.mocked(useStartMeetingBuild).mockReturnValue({
    mutateAsync: startMutateAsync,
    isPending: false,
  } as never);
  advanceMutateAsync.mockResolvedValue(undefined);
  vi.mocked(useAdvanceMeetingBuild).mockReturnValue({
    mutateAsync: advanceMutateAsync,
    isPending: false,
  } as never);
  generate.mockResolvedValue({
    filename: "meeting.pptx",
    slidesGenerated: 12,
    hasBundle: false,
    blobUrl: "blob:deck",
  });
  vi.mocked(usePptAutoGenerate).mockReturnValue({
    progress: {
      phase: "idle",
      phaseLabel: "",
      receivedBytes: 0,
      expectedBytes: 0,
      elapsedMs: 0,
      downloadElapsedMs: 0,
      error: null,
      slidesGenerated: 0,
      hasBundle: false,
      filename: null,
      blobUrl: null,
    },
    isGenerating: false,
    generate,
    reset: vi.fn(),
  } as never);
});

describe("MeetingBuildPanel deck generation", () => {
  it.each(["", "2026-02-30", "invalid-date"])("rejects invalid Start build date %s before POST", (date) => {
    render(<MeetingBuildPanel chapterId="chapter-1" />);
    fireEvent.change(screen.getByLabelText("Pick a date"), { target: { value: date } });
    fireEvent.click(screen.getByRole("button", { name: "Start build" }));
    expect(startMutateAsync).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it.each(["PLANNED", "BUILDING", "READY"] as const)("keeps row D2 over unchanged picker D1 on %s refetch but binds explicit picker D3", async (status) => {
    const d1 = makeBuild("READY", { id: "d1", meetingDate: "2026-08-19" });
    const d2 = makeBuild(status, { id: "d2", meetingDate: "2026-08-26" });
    const d3 = makeBuild("READY", { id: "d3", meetingDate: "2026-09-02" });
    const setBuilds = (builds: MeetingBuild[]) => vi.mocked(useMeetingBuilds).mockReturnValue({ data: { data: builds, canManage: true }, isLoading: false, isError: false } as never);
    setBuilds([d1, d2, d3]);
    const resume = vi.fn().mockResolvedValue(null);
    const auto = { progress: { phase: "idle", phaseLabel: "" }, isGenerating: false, generate, resume };
    vi.mocked(usePptAutoGenerate).mockReturnValue(auto as never);
    const { rerender } = render(<MeetingBuildPanel chapterId="chapter-1" />);
    fireEvent.change(screen.getByLabelText("Pick a date"), { target: { value: d1.meetingDate } });
    await waitFor(() => expect(resume).toHaveBeenLastCalledWith({ chapterId: "chapter-1", meetingDate: d1.meetingDate }));
    fireEvent.click(within(screen.getByTestId("meeting-build-row-d2")).getByRole("button", { name: status === "PLANNED" ? "Start" : "Generate deck" }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(expect.objectContaining({ meetingDate: d2.meetingDate })));
    const count = resume.mock.calls.length;
    vi.mocked(usePptAutoGenerate).mockReturnValue({ ...auto, progress: { phase: "done", phaseLabel: "Ready", downloadUrl: "blob:d2", filename: "d2.zip" } } as never);
    setBuilds([d1, { ...d2, status: "READY" }, d3]);
    rerender(<MeetingBuildPanel chapterId="chapter-1" />);
    expect(resume).toHaveBeenCalledTimes(count);
    expect(within(screen.getByTestId("meeting-build-row-d2")).getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", "blob:d2");
    expect(screen.getAllByRole("link", { name: "Download Deck (ZIP)" })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Pick a date"), { target: { value: d3.meetingDate } });
    await waitFor(() => expect(resume).toHaveBeenLastCalledWith({ chapterId: "chapter-1", meetingDate: d3.meetingDate }));
  });
  it.each(["BUILDING", "READY"] as const)("keeps the active %s build after READY refetch with an older stored build first", async (status) => {
    const older = makeBuild("READY", { id: "older", meetingDate: "2026-08-19" });
    const active = makeBuild(status, { id: "active", meetingDate: "2026-08-26" });
    const setBuilds = (builds: MeetingBuild[]) => vi.mocked(useMeetingBuilds).mockReturnValue({ data: { data: builds, canManage: true }, isLoading: false, isError: false } as never);
    setBuilds([older, active]);
    for (const build of [older, active]) localStorage.setItem(`ppt-generation:chapter-1:${build.meetingDate}`, "stored");
    const resume = vi.fn().mockResolvedValue(null);
    vi.mocked(usePptAutoGenerate).mockReturnValue({ progress: { phase: "idle", phaseLabel: "" }, isGenerating: false, generate, resume } as never);
    const { rerender } = render(<MeetingBuildPanel chapterId="chapter-1" />);
    const row = screen.getByTestId("meeting-build-row-active");
    fireEvent.click(within(row).getByRole("button", { name: /generate deck/i }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(expect.objectContaining({ meetingDate: active.meetingDate })));
    const resumes = resume.mock.calls.length;
    setBuilds([older, { ...active, status: "READY" }]);
    rerender(<MeetingBuildPanel chapterId="chapter-1" />);
    expect(resume).toHaveBeenCalledTimes(resumes);
  });
  it("mounts one shared loader with retry across multiple build rows", () => {
    vi.mocked(useMeetingBuilds).mockReturnValue({ data: { data: [makeBuild("BUILDING"), makeBuild("READY", { id: "other" })], canManage: true }, isLoading: false, isError: false } as never);
    vi.mocked(usePptAutoGenerate).mockReturnValue({ progress: { phase: "error", phaseLabel: "Error", error: "Service unavailable." }, isGenerating: false, generate } as never);
    render(<MeetingBuildPanel chapterId="chapter-1" />);
    expect(screen.getAllByTestId("generate-status-line")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable.");
    expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
  });

  it("resumes the stored building date on return without submitting another job", async () => {
    mockBuilds("BUILDING");
    localStorage.setItem("ppt-generation:chapter-1:2026-08-26", "stored-pointer");
    const resume = vi.fn().mockResolvedValue(null);
    vi.mocked(usePptAutoGenerate).mockReturnValue({ progress: { phase: "rendering", phaseLabel: "Rendering" }, isGenerating: true, generate, resume } as never);
    render(<MeetingBuildPanel chapterId="chapter-1" />);
    await waitFor(() => expect(resume).toHaveBeenCalledWith({ chapterId: "chapter-1", meetingDate: "2026-08-26" }));
    expect(screen.getByRole("status")).toHaveTextContent("Building Your Slides");
    expect(generate).not.toHaveBeenCalled();
  });
  it("generates a newly started build and marks it ready on success", async () => {
    vi.mocked(useMeetingBuilds).mockReturnValue({
      data: { data: [], canManage: true, isPresident: false },
      isLoading: false,
      isError: false,
    } as never);
    startMutateAsync.mockResolvedValueOnce({
      data: makeBuild("BUILDING", {
        id: "new-build",
        meetingDate: "2026-09-02",
      }),
    });
    render(<MeetingBuildPanel chapterId="chapter-1" />);

    fireEvent.change(screen.getByLabelText("Pick a date"), {
      target: { value: "2026-09-02" },
    });
    fireEvent.click(screen.getByRole("button", { name: /start build/i }));

    await waitFor(() => {
      expect(generate).toHaveBeenCalledWith({
        chapterId: expect.any(String),
        meetingDate: "2026-09-02",
        weeklyMembers: [],
      });
    });
    expect(startMutateAsync).toHaveBeenCalledWith("2026-09-02");
    expect(advanceMutateAsync).toHaveBeenCalledWith({
      buildId: "new-build",
      status: "READY",
    });
  });

  it("does not mark a newly started build ready when generation fails", async () => {
    vi.mocked(useMeetingBuilds).mockReturnValue({
      data: { data: [], canManage: true, isPresident: false },
      isLoading: false,
      isError: false,
    } as never);
    startMutateAsync.mockResolvedValueOnce({
      data: makeBuild("BUILDING", {
        id: "new-build",
        meetingDate: "2026-09-02",
      }),
    });
    generate.mockRejectedValueOnce(new Error("renderer unavailable"));
    render(<MeetingBuildPanel chapterId="chapter-1" />);

    fireEvent.change(screen.getByLabelText("Pick a date"), {
      target: { value: "2026-09-02" },
    });
    fireEvent.click(screen.getByRole("button", { name: /start build/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("renderer unavailable");
    });
    expect(advanceMutateAsync).not.toHaveBeenCalledWith({
      buildId: "new-build",
      status: "READY",
    });
  });

  it("generates the planned build deck and marks the build ready on success", async () => {
    render(<MeetingBuildPanel chapterId="chapter-1" />);

    fireEvent.click(screen.getByRole("button", { name: /^start$/i }));

    await waitFor(() => {
      expect(generate).toHaveBeenCalledWith({
        chapterId: expect.any(String),
        meetingDate: "2026-08-26",
        weeklyMembers: [],
      });
    });
    expect(advanceMutateAsync).toHaveBeenNthCalledWith(1, {
      buildId: "build-1",
      status: "BUILDING",
    });
    expect(advanceMutateAsync).toHaveBeenNthCalledWith(2, {
      buildId: "build-1",
      status: "READY",
    });
    expect(toast.success).toHaveBeenCalledWith("PPT generated and build marked ready");
  });

  it("leaves the build out of ready when deck generation fails", async () => {
    generate.mockRejectedValueOnce(new Error("renderer unavailable"));
    render(<MeetingBuildPanel chapterId="chapter-1" />);

    fireEvent.click(screen.getByRole("button", { name: /^start$/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("renderer unavailable");
    });
    expect(advanceMutateAsync).toHaveBeenCalledTimes(1);
    expect(advanceMutateAsync).toHaveBeenCalledWith({
      buildId: "build-1",
      status: "BUILDING",
    });
  });

  it("shows a ZIP download link when a ready build has a generated blob", () => {
    mockBuilds("READY");
    vi.mocked(usePptAutoGenerate).mockReturnValue({
      progress: {
        phase: "done",
        phaseLabel: "Done",
        receivedBytes: 4,
        expectedBytes: 4,
        elapsedMs: 100,
        downloadElapsedMs: 50,
        error: null,
        slidesGenerated: 12,
        hasBundle: false,
        filename: "meeting.pptx",
        downloadUrl: "blob:deck",
      },
      isGenerating: false,
      generate,
      reset: vi.fn(),
    } as never);

    render(<MeetingBuildPanel chapterId="chapter-1" />);

    const reviewLink = screen.getByRole("link", { name: /download deck \(zip\)/i });
    expect(reviewLink).toHaveAttribute("href", "blob:deck");
    expect(reviewLink).toHaveAttribute("download", "meeting.pptx");
  });

  it("shows the ZIP download link only for the generated meeting date", async () => {
    vi.mocked(useMeetingBuilds).mockReturnValue({
      data: {
        data: [
          makeBuild("READY", { id: "build-aug", meetingDate: "2026-08-26" }),
          makeBuild("READY", { id: "build-sep", meetingDate: "2026-09-02" }),
        ],
        canManage: true,
        isPresident: false,
      },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(usePptAutoGenerate).mockReturnValue({
      progress: {
        phase: "done",
        phaseLabel: "Done",
        receivedBytes: 4,
        expectedBytes: 4,
        elapsedMs: 100,
        downloadElapsedMs: 50,
        error: null,
        slidesGenerated: 12,
        hasBundle: false,
        filename: "meeting.pptx",
        downloadUrl: "blob:deck",
      },
      isGenerating: false,
      generate,
      reset: vi.fn(),
    } as never);

    render(<MeetingBuildPanel chapterId="chapter-1" />);
    const septemberRow = screen.getByTestId("meeting-build-row-build-sep");

    fireEvent.click(within(septemberRow).getByRole("button", { name: /generate deck/i }));

    await waitFor(() => {
      expect(within(septemberRow).getByRole("link", { name: /download deck \(zip\)/i }))
        .toHaveAttribute("href", "blob:deck");
    });
    expect(screen.getAllByRole("link", { name: /download deck \(zip\)/i })).toHaveLength(1);
    expect(
      within(screen.getByTestId("meeting-build-row-build-aug")).queryByRole("link", {
        name: /download deck \(zip\)/i,
      }),
    ).toBeNull();
  });
});
