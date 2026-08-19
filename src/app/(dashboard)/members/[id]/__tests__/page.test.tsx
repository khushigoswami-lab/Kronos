import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import MemberDetailPage from "../page";

vi.mock("next/navigation", () => ({
  use: undefined,
}));

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    use: () => ({ id: "m1" }),
  };
});

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1" }),
}));

vi.mock("@/hooks/useMembers", () => ({
  useMember: () => ({
    data: {
      data: {
        id: "m1",
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@x.com",
        status: "ACTIVE",
        monthlyScores: [],
      },
    },
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/components/members/MemberConnectionsDialog", () => ({
  MemberConnectionsDialog: ({ open }: { open: boolean }) =>
    open ? <div>Connections dialog for Ada Lovelace</div> : null,
}));

describe("MemberDetailPage connections", () => {
  it("opens the connections dialog from the detail page", () => {
    render(<MemberDetailPage params={Promise.resolve({ id: "m1" })} />);
    fireEvent.click(screen.getByRole("button", { name: /connections/i }));
    expect(screen.getByText("Connections dialog for Ada Lovelace")).toBeInTheDocument();
  });
});
