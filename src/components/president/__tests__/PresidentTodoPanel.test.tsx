import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PresidentTodoPanel } from "../PresidentTodoPanel";
import { usePresidentTodos } from "@/hooks/usePresidentDashboard";

vi.mock("@/hooks/usePresidentDashboard", () => ({
  usePresidentTodos: vi.fn(),
  useCreatePresidentTodo: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  })),
  useUpdatePresidentTodo: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  })),
  useDeletePresidentTodo: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  })),
}));

const todos = {
  data: [
    {
      id: "t1",
      title: "Prepare agenda",
      notes: "Before Wednesday",
      visibility: "ALL_MEMBERS",
      isCompleted: false,
      completedAt: null,
      completedBy: null,
      displayOrder: 1,
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    },
    {
      id: "t2",
      title: "Call visitor host",
      notes: null,
      visibility: "ROLE_HOLDERS",
      isCompleted: true,
      completedAt: "2026-08-02T00:00:00.000Z",
      completedBy: "u1",
      displayOrder: 2,
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-02T00:00:00.000Z",
    },
  ],
  canManage: true,
};

describe("PresidentTodoPanel", () => {
  beforeEach(() => {
    vi.mocked(usePresidentTodos).mockReturnValue({
      data: todos,
      isLoading: false,
      isError: false,
    } as never);
  });

  it("shows the add form for managers and renders visibility badges", () => {
    render(<PresidentTodoPanel chapterId="chapter-1" />);

    expect(screen.getByPlaceholderText("New to-do…")).toBeInTheDocument();
    expect(screen.getByText("Prepare agenda")).toBeInTheDocument();
    expect(screen.getByText("Call visitor host")).toBeInTheDocument();
    expect(screen.getAllByText("All members").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Role holders").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("1 of 2 done · 1 open")).toBeInTheDocument();
  });

  it("hides the add form and completion controls for members", () => {
    vi.mocked(usePresidentTodos).mockReturnValue({
      data: { ...todos, canManage: false },
      isLoading: false,
      isError: false,
    } as never);

    render(<PresidentTodoPanel chapterId="chapter-1" />);
    expect(screen.queryByPlaceholderText("New to-do…")).not.toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: /Mark "Prepare agenda" done/ });
    expect(checkbox).toBeDisabled();
  });

  it("shows the empty state with an add prompt for managers", () => {
    vi.mocked(usePresidentTodos).mockReturnValue({
      data: { data: [], canManage: true },
      isLoading: false,
      isError: false,
    } as never);

    render(<PresidentTodoPanel chapterId="chapter-1" />);
    expect(
      screen.getByText("Nothing here yet. Add the President's first to-do above."),
    ).toBeInTheDocument();
  });
});
