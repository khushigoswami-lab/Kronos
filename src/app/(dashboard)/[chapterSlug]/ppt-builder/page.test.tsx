import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PPTBuilderPage from "./page";

const emptyMembers = { data: [] };
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "test" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-1" }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: emptyMembers, refetch: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe("PPTBuilderPage L0", () => {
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
    expect(await screen.findByRole("link", { name: "Download ZIP" })).toHaveAttribute("download", "meeting.zip");
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
    expect(screen.getAllByTestId("generate-status-line")).toHaveLength(1);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Your Deck Is Ready");
  });
});
