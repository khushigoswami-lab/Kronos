import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import MembersPage from "../page";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1", isSuperAdmin: false }),
}));

vi.mock("@/hooks/useMembers", () => ({
  useMembers: () => ({
    data: {
      data: [
        { id: "m1", firstName: "Ada", lastName: "Lovelace", email: "ada@x.com", status: "ACTIVE" },
      ],
      pagination: { total: 1 },
    },
    isLoading: false,
    error: null,
  }),
  useCreateMember: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock("@/components/members/MemberConnectionsDialog", () => ({
  MemberConnectionsDialog: ({ open, memberName }: { open: boolean; memberName: string }) =>
    open ? <div>Connections dialog for {memberName}</div> : null,
}));

describe("MembersPage connections", () => {
  it("opens the connections dialog from the members list", () => {
    render(<MembersPage />);
    fireEvent.click(screen.getByRole("button", { name: /connections for Ada Lovelace/i }));
    expect(screen.getByText("Connections dialog for Ada Lovelace")).toBeInTheDocument();
  });
});
