import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PptJobWarning } from "@/lib/ppt/jobs/types";

const mocks = vi.hoisted(() => ({
  warnings: [] as PptJobWarning[], generate: vi.fn(),
  members: { data: [] }, resume: vi.fn(), reset: vi.fn(),
  role: "LT_MEMBER" as "CHAPTER_ADMIN" | "LT_MEMBER",
}));
const omission: PptJobWarning = { code: "SLIDE_OMITTED", slideKey: "test_slide", label: "Test Broken Slide", reason: "Its layout is missing." };

function progress() {
  return { phase: "done", phaseLabel: "Ready", warnings: mocks.warnings,
    downloadUrl: "/api/ppt/jobs/fixture/download?chapterId=fixture", filename: "fixture.zip",
    slidesCount: 2, error: null, jobId: "fixture", statusUrl: "/api/ppt/jobs/fixture",
    startedAt: "2026-10-18T10:00:00Z", completedAt: "2026-10-18T10:00:42Z",
    artifactSize: 163_000_000, expiresAt: "2026-10-19T10:00:42Z", canResume: true };
}
vi.mock("next/navigation", () => ({ usePathname: () => "/fixture/showrunner", useParams: () => ({ chapterSlug: "fixture" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({
  status: "authenticated",
  data: { expires: "2099-01-01", user: {
    id: "warning-surface-user", role: mocks.role, chapterId: "fixture",
    memberId: "member-1", pptMemberActive: true, planKeys: ["ppt"],
    allowedPages: [], designations: ["showrunner"],
  } },
}) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "fixture" }) }));
vi.mock("@/hooks/usePptAutoGenerate", () => ({ usePptAutoGenerate: () => ({ progress: progress(), isGenerating: false, generate: mocks.generate, resume: mocks.resume, reset: mocks.reset }) }));
vi.mock("@/hooks/usePptGenerationJob", () => ({ usePptGenerationJob: () => ({ progress: progress(), isGenerating: false, submit: mocks.generate, resume: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/hooks/usePptBuilderJobResume", () => ({ usePptBuilderJobResume: vi.fn(), clearPptBuilderJobPointer: vi.fn(), createPptBuilderJobPointer: vi.fn(), persistPptBuilderJobPointer: vi.fn() }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: [], defaultSequence: null }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: [], activePreset: null }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: mocks.members, refetch: vi.fn() }) }));
vi.mock("@/hooks/useShowrunner", () => ({
  useMeetingBuilds: () => ({ data: { canManage: true, data: [{ id: "fixture-build", meetingDate: "2026-10-14", status: "READY" }] } }),
  useStartMeetingBuild: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useAdvanceMeetingBuild: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("@/components/ui/date-picker", () => ({ DatePicker: () => <input aria-label="Meeting Date" /> }));

import { GenerateDeckPanel } from "../GenerateDeckPanel";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";
import { MeetingBuildPanel } from "@/components/showrunner/MeetingBuildPanel";
import BuilderPage from "@/app/(dashboard)/[chapterSlug]/ppt-builder/page";

beforeEach(() => {
  mocks.warnings = [];
  mocks.role = "LT_MEMBER";
  mocks.resume.mockResolvedValue(null);
  mocks.generate.mockReset().mockImplementation(async () => ({ ...progress(), status: "READY" }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ data: [], members: [], payload: { slides: {}, enabled: {} }, revision: 0 }), { status: 200, headers: { "Content-Type": "application/json" } }));
});

function assertWarning(visible: boolean) {
  // loader-spec.md 3.2 Ready: "{N} slides . {size} . built in {mm:ss}. Available until {expiry}."
  expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Your Deck Is Ready");
  expect(screen.getByText(/2 slides.*163 MB.*built in 0:42/)).toHaveTextContent(
    `Available until ${new Date("2026-10-19T10:00:42Z").toLocaleString()}.`,
  );
  if (visible) {
    expect(screen.getByText("Test Broken Slide")).toBeInTheDocument();
    expect(screen.getByText(/Its layout is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/1 slide was left out/i)).toBeInTheDocument();
  } else {
    expect(screen.queryByText(/slides? (?:was|were) left out/i)).not.toBeInTheDocument();
  }
}

describe.each([false, true])("finished deck surfaces, warnings=%s", (visible) => {
  beforeEach(() => { mocks.warnings = visible ? [omission] : []; });
  it("Generate panel displays warnings and retains the ZIP download", () => {
    render(<GenerateDeckPanel />);
    assertWarning(visible);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", progress().downloadUrl);
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"] as const)("%s header dialog stays open after generation with warnings and a download link", async (role) => {
    mocks.role = role;
    render(<PptDownloadHeaderButton />);
    fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
    fireEvent.click(screen.getByRole("button", { name: /Download Deck \(ZIP\)/i }));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    assertWarning(visible);
    expect(screen.getByRole("link", { name: /Download Deck \(ZIP\)/i })).toHaveAttribute("href", progress().downloadUrl);
  });
  it("Showrunner Download Deck link includes the warnings", () => {
    render(<MeetingBuildPanel chapterId="fixture" />);
    assertWarning(visible);
    expect(screen.getByRole("link", { name: /Download Deck \(ZIP\)/i })).toHaveAttribute("href", progress().downloadUrl);
  });
  it("manual Builder Download Deck link includes the warnings", async () => {
    render(<BuilderPage />);
    await screen.findByRole("button", { name: /Manual Builder/i });
    fireEvent.click(screen.getByRole("button", { name: /Manual Builder/i }));
    await screen.findByRole("button", { name: /Save & Generate PPT/i });
    assertWarning(visible);
    expect(screen.getAllByRole("link", { name: /Download Deck \(ZIP\)/i }).every((link) => link.getAttribute("href") === progress().downloadUrl)).toBe(true);
  });
});
