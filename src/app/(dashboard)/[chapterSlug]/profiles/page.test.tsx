import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProfilesPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useGenerateProfiles, useMemberProfiles } from "@/hooks/useMemberProfiles";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/useMemberProfiles", () => ({
  useGenerateProfiles: vi.fn(),
  useMemberProfiles: vi.fn(),
}));

describe("ProfilesPage", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useChapterContext).mockReturnValue({
      selectedChapter: { id: "chapter-kronos", slug: "kronos" },
    } as never);
    vi.mocked(useGenerateProfiles).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      isSuccess: false,
    } as never);
    vi.mocked(useMemberProfiles).mockReturnValue({
      data: {
        data: [{
          id: "profile-a",
          memberId: "member-a",
          profileToken: "opaque-profile-token",
          displayFirstName: null,
          displayLastName: null,
          companyName: null,
          member: {
            id: "member-a",
            firstName: "Ada",
            lastName: "Lovelace",
            email: "ada@example.test",
            company: "Analytical Engines",
            category: "Technology",
            status: "ACTIVE",
          },
          _count: { submissions: 0 },
        }],
      },
      isLoading: false,
    } as never);
  });

  it("copies the selected chapter's canonical member form URL", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<ProfilesPage />);

    expect(screen.getByText("/profile/kronos/member-a")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy Link" }));

    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/profile/kronos/member-a`,
    );
  });
});
