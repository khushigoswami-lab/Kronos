import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { DropOffTracking } from "../DropOffTracking";
import { useDropOff } from "@/hooks/useDropOff";

const dropOffData = {
  summary: { active: 8, onLeave: 1, joinedTotal: 12, droppedTotal: 4, netTotal: 8 },
  byMonth: [
    { month: "2026-07", joined: 2, dropped: 1 },
    { month: "2026-08", joined: 1, dropped: 0 },
  ],
  droppedMembers: [
    {
      id: "d1",
      name: "Drop One",
      company: "Co A",
      status: "INACTIVE",
      droppedAt: "2026-07-02T00:00:00.000Z",
      connectedById: null,
      connectedByName: null,
    },
  ],
  recentJoined: [
    {
      id: "j1",
      name: "Join One",
      company: "Co B",
      status: "ACTIVE",
      joinDate: "2026-08-01T00:00:00.000Z",
      droppedAt: null,
      connectedById: null,
      connectedByName: null,
    },
  ],
  activeMembers: [{ id: "j1", name: "Join One" }],
};

vi.mock("@/hooks/useDropOff", () => ({
  useDropOff: vi.fn(),
  useSetConnectedBy: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  })),
}));

describe("DropOffTracking", () => {
  beforeEach(() => {
    vi.mocked(useDropOff).mockReturnValue({
      data: dropOffData,
      isLoading: false,
      isError: false,
    } as never);
  });

  it("renders summary counts, the monthly chart, and both member lists", () => {
    render(<DropOffTracking chapterId="chapter-1" />);

    expect(screen.getByText("Active members")).toBeInTheDocument();
    expect(screen.getAllByText("Joined").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Dropped").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Net")).toBeInTheDocument();

    expect(screen.getByText("Membership drop-off — last 12 months")).toBeInTheDocument();
    expect(screen.getByText(/Dropped members \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/Recently joined \(1\)/)).toBeInTheDocument();
    expect(screen.getByText("Drop One")).toBeInTheDocument();
    expect(screen.getByText("Join One")).toBeInTheDocument();
  });

  it("renders an empty state for the dropped list", () => {
    vi.mocked(useDropOff).mockReturnValue({
      data: { ...dropOffData, droppedMembers: [] },
      isLoading: false,
      isError: false,
    } as never);

    render(<DropOffTracking chapterId="chapter-1" />);
    expect(screen.getByText(/No dropped members yet/)).toBeInTheDocument();
  });
});
