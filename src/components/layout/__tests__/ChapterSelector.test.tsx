import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const primary = {
  id: "primary-id",
  name: "Primary",
  slug: "primary",
  kind: "PRIMARY" as const,
};
const supporting = {
  id: "supporting-id",
  name: "Supporting",
  slug: "supporting",
  kind: "SUPPORTING" as const,
};

const harness = vi.hoisted(() => ({
  update: vi.fn(),
  push: vi.fn(),
  setSelectedChapter: vi.fn(),
  retryChapter: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { role: "CHAPTER_ADMIN", chapterId: "primary-id" } },
    status: "authenticated",
    update: harness.update,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: harness.push }),
  usePathname: () => "/primary/seating",
  useParams: () => ({ chapterSlug: "primary" }),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({
    selectedChapter: { id: "primary-id", name: "Primary", slug: "primary" },
    setSelectedChapter: harness.setSelectedChapter,
    retryChapter: harness.retryChapter,
    isSuperAdmin: false,
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useChapters", () => ({
  useChapters: () => ({ data: undefined, isLoading: false }),
}));

vi.mock("sonner", () => ({ toast: { error: harness.toastError } }));

vi.mock("@/components/ui/select", () => ({
  Select: ({
    onValueChange,
    children,
  }: {
    onValueChange?: (value: string) => void;
    children: ReactNode;
  }) => (
    <div>
      <button type="button" onClick={() => onValueChange?.("supporting-id")}>
        Switch to Supporting
      </button>
      {children}
    </div>
  ),
  SelectContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  SelectItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  SelectValue: () => null,
}));

import { ChapterSelector } from "../ChapterSelector";

function chapterAccessResponse() {
  return Response.json({ data: [primary, supporting] });
}

async function renderSelector() {
  render(<ChapterSelector />);
  await screen.findByRole("button", { name: "Switch to Supporting" });
}

describe("ChapterSelector supporting-chapter switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets the target chapter before replacing the old JWT and then navigates with the confirmed target", async () => {
    const events: string[] = [];
    harness.setSelectedChapter.mockImplementation((chapter: { id: string }) =>
      events.push(`selected:${chapter.id}`),
    );
    harness.update.mockImplementation(async (input: { chapterId: string }) => {
      events.push(`updated:${input.chapterId}`);
      return { user: { chapterId: "supporting-id" } };
    });
    harness.push.mockImplementation((path: string) =>
      events.push(`pushed:${path}`),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/me/chapter-access") return chapterAccessResponse();
        events.push("switch-request");
        return Response.json({ data: supporting });
      }),
    );

    await renderSelector();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to Supporting" }),
    );

    await waitFor(() =>
      expect(harness.push).toHaveBeenCalledWith("/supporting/seating"),
    );
    expect(harness.setSelectedChapter).toHaveBeenCalledWith(
      expect.objectContaining({ id: "supporting-id", slug: "supporting" }),
    );
    expect(harness.update).toHaveBeenCalledWith({ chapterId: "supporting-id" });
    expect(events).toEqual([
      "selected:supporting-id",
      "switch-request",
      "updated:supporting-id",
      "pushed:/supporting/seating",
    ]);
  });

  it("restores the current chapter and reports a rejected switch request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/me/chapter-access") return chapterAccessResponse();
        return Response.json({ error: "Access was revoked" }, { status: 403 });
      }),
    );

    await renderSelector();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to Supporting" }),
    );

    await waitFor(() => expect(harness.retryChapter).toHaveBeenCalledTimes(1));
    expect(harness.toastError).toHaveBeenCalledWith("Access was revoked");
    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.push).not.toHaveBeenCalled();
  });

  it("restores the current chapter when session activation confirms the old chapter", async () => {
    harness.update.mockResolvedValue({ user: { chapterId: "primary-id" } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/me/chapter-access"
          ? chapterAccessResponse()
          : Response.json({ data: supporting }),
      ),
    );

    await renderSelector();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to Supporting" }),
    );

    await waitFor(() => expect(harness.retryChapter).toHaveBeenCalledTimes(1));
    expect(harness.toastError).toHaveBeenCalledWith(
      "Could not activate the selected chapter.",
    );
    expect(harness.push).not.toHaveBeenCalled();
  });

  it("restores the current chapter and reports a thrown session activation error", async () => {
    harness.update.mockRejectedValue(new Error("Session unavailable"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/me/chapter-access"
          ? chapterAccessResponse()
          : Response.json({ data: supporting }),
      ),
    );

    await renderSelector();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to Supporting" }),
    );

    await waitFor(() => expect(harness.retryChapter).toHaveBeenCalledTimes(1));
    expect(harness.toastError).toHaveBeenCalledWith("Session unavailable");
    expect(harness.push).not.toHaveBeenCalled();
  });
});
