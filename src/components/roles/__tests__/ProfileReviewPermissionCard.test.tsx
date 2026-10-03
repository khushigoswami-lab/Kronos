import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: vi.fn() }));
vi.mock("@/hooks/useChapterSettings", () => ({ useChapterSettings: vi.fn(), useUpdateChapterSettings: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapterSettings, useUpdateChapterSettings } from "@/hooks/useChapterSettings";
import { ProfileReviewPermissionCard } from "../ProfileReviewPermissionCard";

describe("ProfileReviewPermissionCard", () => {
  const mutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: "chapter-a", isSuperAdmin: false } as never);
    vi.mocked(useSession).mockReturnValue({ data: { user: { role: "CHAPTER_ADMIN" } } } as never);
    vi.mocked(useChapterSettings).mockReturnValue({ data: { profileReviewApprovalRoles: ["vp"] }, isLoading: false } as never);
    vi.mocked(useUpdateChapterSettings).mockReturnValue({ mutateAsync, isPending: false } as never);
    mutateAsync.mockResolvedValue({});
  });

  it("adds Showrunner through the canonical narrow policy patch", async () => {
    render(<ProfileReviewPermissionCard />);

    expect(screen.getByRole("checkbox", { name: "Vice President" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Showrunner" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Showrunner" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
      chapterId: "chapter-a",
      data: { profileReviewApprovalRoles: ["vp", "showrunner"] },
    }));
  });

  it("does not offer a policy mutation to a non-administrator", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user: { role: "SHOWRUNNER" } } } as never);
    render(<ProfileReviewPermissionCard />);

    expect(screen.getByRole("checkbox", { name: "Vice President" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Showrunner" })).toBeDisabled();
  });
});
