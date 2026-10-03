import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({ selectedChapterId: "chapter-a" }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => context }));
vi.mock("@/components/bni-automation", () => ({
  CredentialForm: ({ initialStatus }: { initialStatus?: { bniConnectChapterName?: string } }) =>
    <div>{initialStatus?.bniConnectChapterName ?? "Empty credentials"}</div>,
  FetchStatusCard: () => null,
  FetchButton: () => null,
}));
import { BniAutomationTab } from "./BniAutomationTab";

describe("BNI automation tab chapter scope", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ignores credentials from a delayed prior chapter selection", async () => {
    let finishA!: (response: Response) => void;
    context.selectedChapterId = "chapter-a";
    vi.stubGlobal("fetch", vi.fn((url: string) => url.includes("/chapter-a/")
      ? new Promise<Response>((resolve) => { finishA = resolve; })
      : Promise.resolve({ ok: true, json: async () => ({ hasCredentials: true, bniConnectChapterName: "Chapter B" }) } as Response)));
    const { rerender } = render(<BniAutomationTab />);
    context.selectedChapterId = "chapter-b";
    rerender(<BniAutomationTab />);
    await screen.findByText("Chapter B");
    await act(async () => finishA({ ok: true, json: async () => ({ hasCredentials: true, bniConnectChapterName: "Chapter A" }) } as Response));
    expect(screen.queryByText("Chapter A")).not.toBeInTheDocument();
    expect(screen.getByText("Chapter B")).toBeInTheDocument();
  });
});
