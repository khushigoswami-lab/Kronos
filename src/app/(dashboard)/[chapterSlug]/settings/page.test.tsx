import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  useParams: vi.fn(() => ({ chapterSlug: "kronos" })),
}));

vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({
    data: { user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" } },
    status: "authenticated",
    update: vi.fn(),
  })),
}));

vi.mock("@/components/settings/SupportingChaptersCard", () => ({
  SupportingChaptersCard: () => <div>Supporting chapters card</div>,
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

function renderSettingsPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SettingsPage /></QueryClientProvider>);
}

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

  it("mounts ChapterInfoTab with meeting day details by default", () => {
    renderSettingsPage();

    expect(screen.getByText("Chapter Information")).toBeInTheDocument();
    expect(screen.getByText("Meeting Day")).toBeInTheDocument();
  });

  it("switches tabs when clicking on category buttons", async () => {
    const { fireEvent } = await import("@testing-library/react");
    renderSettingsPage();

    // Click Presentation tab
    const presentationTabs = screen.getAllByRole("tab", { name: /Presentation/i });
    fireEvent.click(presentationTabs[0]);

    expect(screen.getByText("PPT defaults tab")).toBeInTheDocument();
    expect(screen.getByText("PPT layout option card")).toBeInTheDocument();
    expect(screen.getByText("Meeting audio card")).toBeInTheDocument();

    // Click BNI Automation tab
    const bniTabs = screen.getAllByRole("tab", { name: /BNI Automation/i });
    fireEvent.click(bniTabs[0]);

    expect(screen.getByText("BNI automation tab")).toBeInTheDocument();
    expect(screen.getByText("Scheduling tab")).toBeInTheDocument();

    // Click Scoring & Rules tab
    const rulesTabs = screen.getAllByRole("tab", { name: /Scoring & Rules/i });
    fireEvent.click(rulesTabs[0]);

    expect(screen.getByText("Scoring rules tab")).toBeInTheDocument();

    // Click Profile tab
    const profileTabs = screen.getAllByRole("tab", { name: /My Profile/i });
    fireEvent.click(profileTabs[0]);

    expect(screen.getByText("Profile tab")).toBeInTheDocument();
  });
});
