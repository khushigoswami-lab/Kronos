import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Layout from "../layout";
const context = vi.hoisted(() => ({
  selectedChapterId: "a",
  isLoading: false,
  chapterError: null as string | null,
  retryChapter: vi.fn(),
}));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => context,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/kronos/seating" }));
vi.mock("@/components/layout/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/Header", () => ({ Header: () => null }));
vi.mock("@/components/bni-automation", () => ({
  BniConnectBanner: () => null,
}));
vi.mock("@/components/dashboard/OverdueBanner", () => ({
  OverdueBanner: () => null,
}));
vi.mock("@/components/dashboard/SeatLimitWarningBanner", () => ({
  SeatLimitWarningBanner: () => null,
}));
vi.mock("@/components/account/SeatLimitSessionGuard", () => ({
  SeatLimitSessionGuard: () => null,
}));
function DraftInput() {
  const [name, setName] = useState("");
  return (
    <input
      aria-label="Draft member"
      value={name}
      onChange={(event) => setName(event.target.value)}
    />
  );
}
beforeEach(() => {
  context.selectedChapterId = "a";
  context.isLoading = false;
  context.chapterError = null;
  context.retryChapter.mockReset();
});
describe("chapter dashboard boundary", () => {
  it("holds chapter pages until chapter identity is loaded", () => {
    context.isLoading = true;
    render(
      <Layout>
        <DraftInput />
      </Layout>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(/loading chapter/i);
    expect(screen.queryByLabelText("Draft member")).toBeNull();
  });
  it("shows a retryable chapter error and blocks chapter content", async () => {
    context.chapterError = "Chapter not found";
    render(
      <Layout>
        <DraftInput />
      </Layout>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Chapter not found");
    expect(screen.queryByLabelText("Draft member")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(context.retryChapter).toHaveBeenCalledOnce();
  });
  it("resets chapter-local form state when the chapter changes", async () => {
    const view = render(
      <Layout>
        <DraftInput />
      </Layout>,
    );
    await userEvent.type(
      screen.getByLabelText("Draft member"),
      "Old chapter member",
    );
    context.selectedChapterId = "b";
    view.rerender(
      <Layout>
        <DraftInput />
      </Layout>,
    );
    expect(screen.getByLabelText("Draft member")).toHaveValue("");
  });
});
