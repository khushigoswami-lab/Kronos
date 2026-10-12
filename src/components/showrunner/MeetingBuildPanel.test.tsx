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

it("shows compact generation progress instead of only a spinner", () => {
  vi.mocked(useMeetingBuilds).mockReturnValue({ data: { data: [], canManage: true }, isLoading: false, isError: false } as never);
  vi.mocked(usePptAutoGenerate).mockReturnValue({ isGenerating: true, generate, progress: { phase: "rendering", phaseLabel: "Rendering" } } as never);
  render(<MeetingBuildPanel chapterId="chapter-1" />);
  expect(screen.getByText("Building Your Slides")).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
});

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

  it("shows a review deck link when a ready build has a generated blob", () => {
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

    const reviewLink = screen.getByRole("link", { name: /review deck/i });
    expect(reviewLink).toHaveAttribute("href", "blob:deck");
    expect(reviewLink).toHaveAttribute("download", "meeting.pptx");
  });

  it("shows the review deck link only for the generated meeting date", async () => {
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
      expect(within(septemberRow).getByRole("link", { name: /review deck/i }))
        .toHaveAttribute("href", "blob:deck");
    });
    expect(screen.getAllByRole("link", { name: /review deck/i })).toHaveLength(1);
    expect(
      within(screen.getByTestId("meeting-build-row-build-aug")).queryByRole("link", {
        name: /review deck/i,
      }),
    ).toBeNull();
  });
});
