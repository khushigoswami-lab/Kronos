import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import ShowrunnerPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  useAdvanceMeetingBuild,
  useMeetingBuilds,
  useShowrunnerSummary,
  type MeetingBuild,
} from "@/hooks/useShowrunner";
import { GenerateDeckPanel } from "@/components/ppt/GenerateDeckPanel";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/useShowrunner", () => ({
  useShowrunnerSummary: vi.fn(),
  useMeetingBuilds: vi.fn(),
  useAdvanceMeetingBuild: vi.fn(),
}));

vi.mock("@/components/showrunner/MeetingOverview", () => ({
  MeetingOverview: () => <div>Meeting overview</div>,
}));

vi.mock("@/components/showrunner/MeetingBuildPanel", () => ({
  MeetingBuildPanel: () => <div>Meeting build panel</div>,
}));

vi.mock("@/components/showrunner/PresidentUpdatesPanel", () => ({
  PresidentUpdatesPanel: () => <div>President updates panel</div>,
}));

vi.mock("@/components/ppt/GenerateDeckPanel", () => ({
  GenerateDeckPanel: vi.fn(() => <div>Generate deck panel</div>),
}));

const advanceMutateAsync = vi.fn();

function makeBuild(status: MeetingBuild["status"], overrides: Partial<MeetingBuild>): MeetingBuild {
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: "chapter-1" } as never);
  vi.mocked(useShowrunnerSummary).mockReturnValue({
    data: { isPresident: false },
  } as never);
  vi.mocked(useMeetingBuilds).mockReturnValue({
    data: {
      data: [
        makeBuild("READY", { id: "ready-build", meetingDate: "2026-08-26" }),
        makeBuild("BUILDING", { id: "building-build", meetingDate: "2026-09-02" }),
      ],
      canManage: true,
      isPresident: false,
    },
    isLoading: false,
    isError: false,
  } as never);
  advanceMutateAsync.mockResolvedValue(undefined);
  vi.mocked(useAdvanceMeetingBuild).mockReturnValue({
    mutateAsync: advanceMutateAsync,
    isPending: false,
  } as never);
});

describe("ShowrunnerPage deck generation reuse", () => {
  it("locks GenerateDeckPanel to the latest build date and marks a matching BUILDING build ready after generate", async () => {
    render(<ShowrunnerPage />);

    expect(screen.getByText("Generate deck panel")).toBeInTheDocument();
    expect(GenerateDeckPanel).toHaveBeenCalledWith(
      expect.objectContaining({
        meetingDate: "2026-09-02",
        onGenerated: expect.any(Function),
      }),
      undefined,
    );

    const props = vi.mocked(GenerateDeckPanel).mock.calls[0][0] as {
      onGenerated: () => Promise<void>;
    };
    await props.onGenerated();

    expect(advanceMutateAsync).toHaveBeenCalledWith({
      buildId: "building-build",
      status: "READY",
    });
  });
});
