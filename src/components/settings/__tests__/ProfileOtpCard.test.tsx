import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: vi.fn() }));
vi.mock("@/hooks/useChapterSettings", () => ({ useChapterSettings: vi.fn(), useUpdateChapterSettings: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapterSettings, useUpdateChapterSettings } from "@/hooks/useChapterSettings";
import { ProfileOtpCard } from "../ProfileOtpCard";

describe("ProfileOtpCard", () => {
  const mutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: "chapter-a", isSuperAdmin: false } as never);
    vi.mocked(useSession).mockReturnValue({ data: { user: { role: "CHAPTER_ADMIN" } } } as never);
    vi.mocked(useChapterSettings).mockReturnValue({ data: { maxPerSlide: 6, requireProfileOtp: false }, isLoading: false } as never);
    vi.mocked(useUpdateChapterSettings).mockReturnValue({ mutateAsync, isPending: false } as never);
    mutateAsync.mockResolvedValue({});
  });

  it("renders the persisted policy and sends only the narrow OTP patch", async () => {
    render(<ProfileOtpCard />);

    expect(screen.getByTestId("profile-otp-policy-state")).toHaveTextContent("Verification is not required");
    fireEvent.click(screen.getByRole("button", { name: "Require email verification" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
      chapterId: "chapter-a",
      data: { requireProfileOtp: true },
    }));
  });

  it("does not offer a settings mutation to a non-administrator", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user: { role: "SHOWRUNNER" } } } as never);
    render(<ProfileOtpCard />);

    expect(screen.getByRole("button", { name: "Require email verification" })).toBeDisabled();
  });
});
