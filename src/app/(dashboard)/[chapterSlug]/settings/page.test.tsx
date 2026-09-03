import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import SettingsPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({ data: { user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" } } })),
}));

vi.mock("@/components/settings/ProfileTab", () => ({
  ProfileTab: () => <div>Profile tab</div>,
}));

vi.mock("@/components/settings/BniAutomationTab", () => ({
  BniAutomationTab: () => <div>BNI automation tab</div>,
}));

vi.mock("@/components/settings/SchedulingTab", () => ({
  SchedulingTab: () => <div>Scheduling tab</div>,
}));

vi.mock("@/components/settings/ChapterPPTDefaultsTab", () => ({
  ChapterPPTDefaultsTab: () => <div>PPT defaults tab</div>,
}));

vi.mock("@/components/settings/WhatsAppSettingsTab", () => ({
  WhatsAppSettingsTab: () => <div>WhatsApp settings tab</div>,
}));

vi.mock("@/components/audio/MeetingAudioCard", () => ({
  MeetingAudioCard: () => <div>Meeting audio card</div>,
}));

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.mocked(useChapterContext).mockReturnValue({
      selectedChapterId: "chapter-1",
      selectedChapter: {
        id: "chapter-1",
        name: "Kronos",
        meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata",
        currency: "INR",
        membershipFee: "5000",
        updatedAt: "2026-08-19T00:00:00.000Z",
        users: [],
      },
      setSelectedChapter: vi.fn(),
      isLoading: false,
      isSuperAdmin: false,
    } as never);
  });

  it("mounts ChapterInfoTab with meeting day details", () => {
    render(<SettingsPage />);

    expect(screen.getByText("Chapter Information")).toBeInTheDocument();
    expect(screen.getByText("Meeting Day")).toBeInTheDocument();
  });
});
