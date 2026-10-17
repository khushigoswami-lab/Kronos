import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PPTBuilderPage from "./page";

const emptyMembers = { data: [] };
const context = vi.hoisted(() => ({ selectedChapterId: "chapter-1" }));
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "test" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => context }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: emptyMembers, refetch: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("@/components/ui/date-picker", () => ({ DatePicker: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => <input aria-label="Builder date" value={value} onChange={(event) => onChange(event.target.value)} /> }));

beforeEach(() => { localStorage.clear(); context.selectedChapterId = "chapter-1"; });
afterEach(() => { vi.restoreAllMocks(); });

describe("PPTBuilderPage L0", () => {
  it("restores the ready job through chapter round-trip and binds selected date and mode", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const statusUrl = `/api/ppt/jobs/${id}?chapterId=chapter-1`;
    const downloadUrl = `/api/ppt/jobs/${id}/download?chapterId=chapter-1`;
    const first = { chapterId: "chapter-1", meetingDate: "2026-10-14", mode: "auto", storageKey: "ppt-builder-generation:chapter-1:2026-10-14:auto" };
    localStorage.setItem("ppt-builder-current-job:chapter-1", JSON.stringify(first));
    for (const [date, mode] of [["2026-10-14", "auto"], ["2026-10-21", "auto"], ["2026-10-21", "manual"]]) {
      localStorage.setItem(`ppt-builder-generation:chapter-1:${date}:${mode}`, JSON.stringify({ jobId: id, chapterId: "chapter-1", meetingDate: date, statusUrl, downloadUrl }));
    }
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => new Response(JSON.stringify(url === statusUrl ? {
      jobId: id, chapterId: "chapter-1", status: "READY", phase: "ready", queuePosition: null,
      slidesCount: 1, slideKeys: ["one"], filename: "meeting.zip", artifactSize: 1024, etag: '"ready"',
      createdAt: "2026-10-15T04:00:00Z", startedAt: "2026-10-15T04:00:01Z", completedAt: "2026-10-15T04:00:42Z", expiresAt: "2026-10-16T04:00:42Z", error: null, statusUrl, downloadUrl,
    } : { data: [], slides: [], members: [] }), { status: 200 }));
    const { rerender } = render(<PPTBuilderPage />);
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(screen.getByLabelText("Builder date")).toHaveValue("2026-10-14");
    context.selectedChapterId = "chapter-2";
    rerender(<PPTBuilderPage />);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).toBeNull());
    context.selectedChapterId = "chapter-1";
    rerender(<PPTBuilderPage />);
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    fireEvent.change(screen.getByLabelText("Builder date"), { target: { value: "2026-10-21" } });
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    fireEvent.click(screen.getByRole("button", { name: "Manual Builder" }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(fetchMock.mock.calls.filter(([url]) => url === statusUrl)).toHaveLength(4);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
  });
  it.each(["", "2026-02-30", "bad-date"])("rejects invalid selected date %s without a generation POST or pointer", async (date) => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 }));
    render(<PPTBuilderPage />);
    fireEvent.change(await screen.findByLabelText("Builder date"), { target: { value: date } });
    fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    expect(localStorage.getItem("ppt-builder-current-job:chapter-1")).toBeNull();
  });
  it("keeps a failed generation visible and leaves its existing generate control usable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (url === "/api/ppt/auto-generate" && init?.method === "POST") throw new TypeError("private backend detail");
      return new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 });
    });
    render(<PPTBuilderPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Auto Generate PPT" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to reach the PPT service");
    expect(alert).not.toHaveTextContent("private backend detail");
    expect(screen.getByRole("button", { name: "Auto Generate PPT" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
  });

  it("renders one ready loader and native download across both builder controls", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (url === "/api/ppt/auto-generate" && init?.method === "POST") return new Response(JSON.stringify({
        jobId: id, chapterId: "chapter-1", status: "READY", phase: "ready", queuePosition: null,
        slidesCount: 1, slideKeys: ["one"], filename: "meeting.zip", artifactSize: 1024, etag: '"ready"',
        createdAt: "2026-10-15T04:00:00Z", startedAt: "2026-10-15T04:00:01Z", completedAt: "2026-10-15T04:00:42Z", expiresAt: "2026-10-16T04:00:42Z", error: null, deduplicated: false,
        statusUrl: `/api/ppt/jobs/${id}?chapterId=chapter-1`, downloadUrl: `/api/ppt/jobs/${id}/download?chapterId=chapter-1`,
      }), { status: 202 });
      return new Response(JSON.stringify({ data: [], slides: [], members: [] }), { status: 200 });
    });
    render(<PPTBuilderPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Auto Generate PPT" }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("download", "meeting.zip");
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
    expect(screen.getAllByTestId("generate-status-line")).toHaveLength(1);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Your Deck Is Ready");
  });
});
