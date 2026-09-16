import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import SettingsPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ replace: vi.fn(), push: vi.fn() })),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  usePathname: vi.fn(() => "/kronos/settings"),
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

vi.mock("@/components/audio/MeetingAudioCard", () => ({
  MeetingAudioCard: () => <div>Meeting audio card</div>,
}));

vi.mock("@/components/settings/PptLayoutOptionCard", () => ({
  PptLayoutOptionCard: () => <div>PPT layout option card</div>,
}));

vi.mock("@/components/settings/ScoringRulesTab", () => ({
  ScoringRulesTab: () => <div>Scoring rules tab</div>,
}));

vi.mock("@/components/settings/ImportMappingsTab", () => ({
  ImportMappingsTab: () => <div>Import mappings tab</div>,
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

  it("switches tabs when clicking on category buttons", async () => {
    const { fireEvent } = await import("@testing-library/react");
    render(<SettingsPage />);

    // Click Presentation tab
    const presentationTab = screen.getByRole("tab", { name: /Presentation/i });
    fireEvent.click(presentationTab);

    expect(screen.getByText("PPT defaults tab")).toBeInTheDocument();
    expect(screen.getByText("PPT layout option card")).toBeInTheDocument();
    expect(screen.getByText("Meeting audio card")).toBeInTheDocument();

    // Click BNI Automation tab
    const bniTab = screen.getByRole("tab", { name: /BNI Automation/i });
    fireEvent.click(bniTab);

    expect(screen.getByText("BNI automation tab")).toBeInTheDocument();
    expect(screen.getByText("Scheduling tab")).toBeInTheDocument();

    // Click Profile tab
    const profileTab = screen.getByRole("tab", { name: /Profile/i });
    fireEvent.click(profileTab);

    expect(screen.getByText("Profile tab")).toBeInTheDocument();
  });

  it("filters settings in real-time when searching in setting finder", async () => {
    const { fireEvent } = await import("@testing-library/react");
    render(<SettingsPage />);

    const searchInput = screen.getByPlaceholderText(/Find a setting/i);
    fireEvent.change(searchInput, { target: { value: "audio" } });

    expect(screen.getByText("Meeting Audio Soundtrack")).toBeInTheDocument();

    // Clicking the result jumps to presentations tab
    const resultBtn = screen.getByText("Meeting Audio Soundtrack").closest("button");
    if (resultBtn) {
      fireEvent.click(resultBtn);
    }
    expect(screen.getByText("PPT defaults tab")).toBeInTheDocument();
  });

  it("switches to appropriate tab when quick-jump chip is clicked", async () => {
    const { fireEvent } = await import("@testing-library/react");
    render(<SettingsPage />);

    const chip = screen.getByRole("button", { name: "Change Password" });
    fireEvent.click(chip);

    expect(screen.getByText("Profile tab")).toBeInTheDocument();
  });
});

