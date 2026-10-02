import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminAnalyticsPage from "./page";

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
  refetchChapters: vi.fn(),
  useAdminAnalytics: vi.fn(),
  useChapters: vi.fn(),
}));

vi.mock("@/hooks/useAdminAnalytics", () => ({
  useAdminAnalytics: mocks.useAdminAnalytics,
}));

vi.mock("@/hooks/useChapters", () => ({
  useChapters: mocks.useChapters,
}));

const overview = {
  data: {
    data: Array.from({ length: 20 }, (_, index) => ({
        id: `chapter-${index}`,
        name: `Chapter ${index}`,
        status: "ACTIVE",
        _count: { members: 1, users: 1 },
    })),
    pagination: { page: 1, limit: 20, total: 201, totalPages: 11 },
  },
  isLoading: false,
  isError: false,
  error: null,
  refetch: mocks.refetchChapters,
};

const analytics = {
  filters: { chapterStatus: null, userStatus: null, userRole: null },
  chapters: { total: 201, active: 101, inactive: 100, members: 402 },
  users: {
    total: 201,
    active: 101,
    inactive: 100,
    pending: 0,
    superAdmins: 1,
    chapterAdmins: 200,
  },
};

describe("AdminAnalyticsPage", () => {
  beforeEach(() => {
    mocks.refetch.mockReset();
    mocks.refetchChapters.mockReset();
    mocks.useAdminAnalytics.mockReturnValue({
      data: analytics,
      isLoading: false,
      isError: false,
      error: null,
      refetch: mocks.refetch,
    });
    mocks.useChapters.mockReturnValue(overview);
  });

  it("renders true aggregate totals beyond the first 100 rows", () => {
    render(<AdminAnalyticsPage />);

    expect(screen.getAllByText("201")).toHaveLength(2);
    expect(screen.getByText("402")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
    expect(screen.getAllByText("101")).toHaveLength(3);
    expect(screen.getByText("Showing 1–20 of 201 chapters")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("shows a recoverable error instead of presenting failed data as zeros", async () => {
    mocks.useAdminAnalytics.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Analytics temporarily unavailable"),
      refetch: mocks.refetch,
    });

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("Analytics temporarily unavailable");
    expect(screen.queryByText("Total Chapters")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });

  it("labels the loading state for assistive technology", () => {
    mocks.useAdminAnalytics.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: mocks.refetch,
    });

    render(<AdminAnalyticsPage />);

    expect(screen.getByRole("status", { name: "Loading analytics" })).toBeInTheDocument();
  });

  it("keeps a paged overview failure separate from true platform aggregates", async () => {
    mocks.useChapters.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Chapter overview unavailable"),
      refetch: mocks.refetchChapters,
    });

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    expect(screen.getByText("Total Chapters")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Chapter overview unavailable");

    await user.click(screen.getByRole("button", { name: "Retry chapter overview" }));
    expect(mocks.refetchChapters).toHaveBeenCalledOnce();
  });

  it("requests the next bounded overview page without changing aggregate totals", async () => {
    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(mocks.useChapters).toHaveBeenLastCalledWith({ page: 2, limit: 20 });
    expect(screen.getAllByText("201")).toHaveLength(2);
  });
});
