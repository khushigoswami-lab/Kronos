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
  });
});
