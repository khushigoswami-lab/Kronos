import { createContext, useContext, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { nextWednesday } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  sequences: [] as Array<{
    id: string;
    name: string;
    deckType: string;
    isDefault: boolean;
    orderedSlideDefinitionIds: string[];
  }>,
}));

vi.mock("sonner", () => ({ toast: mocks }));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-7" }),
}));

vi.mock("@/hooks/usePptSequences", () => ({
  usePptSequences: () => ({
    sequences: mocks.sequences,
    defaultSequence: mocks.sequences.find((sequence) => sequence.isDefault) ?? null,
    isLoading: false,
    error: null,
  }),
}));

// Radix Select needs pointer APIs jsdom lacks; a context-backed stub keeps the
// panel's value/onValueChange/disabled wiring observable.
const SelectContext = createContext<{
  value?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
}>({});
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    disabled,
    children,
  }: {
    value?: string;
    onValueChange?: (value: string) => void;
    disabled?: boolean;
    children: ReactNode;
  }) => (
    <SelectContext.Provider value={{ value, onValueChange, disabled }}>
      <div data-testid="deck-select" data-value={value}>{children}</div>
    </SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode; id?: string }) => {
    const ctx = useContext(SelectContext);
    return <button type="button" disabled={ctx.disabled} {...props}>{children}</button>;
  },
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
    const ctx = useContext(SelectContext);
    return (
      <button type="button" role="option" aria-selected={ctx.value === value} onClick={() => ctx.onValueChange?.(value)}>
        {children}
      </button>
    );
  },
}));

import { GenerateDeckPanel } from "./GenerateDeckPanel";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function readyAdmission() {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-7",
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 4,
    slideKeys: ["one", "two", "three", "four"],
    filename: "meeting.zip",
    artifactSize: 1024,
    etag: '"ready"',
    createdAt: "2026-08-26T10:00:00Z",
    startedAt: "2026-08-26T10:00:01Z",
    completedAt: "2026-08-26T10:00:02Z",
    expiresAt: "2026-08-27T10:00:02Z",
    error: null,
    deduplicated: false,
    statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter-7`,
    downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-7`,
  };
}

beforeEach(() => {
  localStorage.clear();
  mocks.success.mockReset();
  mocks.error.mockReset();
  mocks.sequences = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("GenerateDeckPanel", () => {
  it("renders the date picker and an enabled generate button", () => {
    render(<GenerateDeckPanel />);
    const meetingDatePicker = screen.getByLabelText("Meeting date");
    expect(meetingDatePicker).toHaveAttribute("id", "generate-meeting-date");
    expect(meetingDatePicker).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: /auto generate ppt/i })).not.toBeDisabled();
  });

  it("defaults the date picker to next Wednesday", () => {
    const date = nextWednesday(new Date());
    const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const expected = `${String(date.getDate()).padStart(2, "0")}-${month[date.getMonth()]}-${date.getFullYear()}`;

    render(<GenerateDeckPanel />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("uses the selected chapter and exposes the authenticated ZIP link without byte UI", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));

    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    const link = await screen.findByRole("link", { name: /download zip/i });
    expect(link).toHaveAttribute("href", `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-7`);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Ready");
    expect(screen.queryByText(/MB|ETA|left|received/i)).not.toBeInTheDocument();
    expect(mocks.success).toHaveBeenCalledWith("ZIP ready with 4 slides");
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toMatchObject({
      chapterId: "chapter-7",
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /auto generate ppt/i })).not.toBeDisabled(),
    );
  });

  it("keeps a durable champion page-cap advisory visible with the ready download", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      ...readyAdmission(),
      warnings: [{
        code: "CHAMPION_PAGE_CAP_EXCEEDED",
        slideKey: "slide_37_champions",
        configuredCap: 1,
        requiredPages: 3,
      }],
    }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    }));

    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Champion recognition will include all 3 required pages; the chapter advisory limit is 1.",
    );
    expect(screen.getByRole("link", { name: /download zip/i })).toBeInTheDocument();
  });

  describe("saved deck picker", () => {
    const decks = [
      { id: "deck-weekly", name: "Weekly deck", deckType: "DEFAULT_MEETING_SEQUENCE", isDefault: true, orderedSlideDefinitionIds: ["a", "b", "c"] },
      { id: "deck-short", name: "Short deck", deckType: "DEFAULT_MEETING_SEQUENCE", isDefault: false, orderedSlideDefinitionIds: ["a"] },
    ];

    function mockReadyFetch() {
      return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    }

    it("is hidden when the chapter has no saved decks and leaves the deck choice to the server", async () => {
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.queryByTestId("deck-select")).not.toBeInTheDocument();
      expect(screen.queryByText("Saved deck")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: /download zip/i });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("sequenceId");
    });

    it("defaults to the chapter default deck and generates from it", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.getByText("Saved deck")).toBeInTheDocument();
      expect(screen.getByTestId("deck-select")).toHaveAttribute("data-value", "deck-weekly");
      expect(screen.getByRole("option", { name: "Current slide order" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /Weekly deck/ })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: /download zip/i });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBe("deck-weekly");
    });

    it("generates from another saved deck when the user picks it", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(screen.getByRole("option", { name: /Short deck/ }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: /download zip/i });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBe("deck-short");
    });

    it("sends sequenceId null for the current slide order option", async () => {
      mocks.sequences = decks;
      const fetchSpy = mockReadyFetch();
      render(<GenerateDeckPanel />);

      fireEvent.click(screen.getByRole("option", { name: "Current slide order" }));
      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await screen.findByRole("link", { name: /download zip/i });
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBeNull();
    });

    it("selects the current slide order when no saved deck is the default", () => {
      mocks.sequences = decks.map((deck) => ({ ...deck, isDefault: false }));
      mockReadyFetch();
      render(<GenerateDeckPanel />);

      expect(screen.getByTestId("deck-select")).toHaveAttribute("data-value", "current");
    });

    it("disables the picker while a deck is generating", async () => {
      mocks.sequences = decks;
      vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
      render(<GenerateDeckPanel />);

      const trigger = document.getElementById("generate-saved-deck");
      expect(trigger).not.toBeNull();
      expect(trigger).not.toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
      await waitFor(() => expect(document.getElementById("generate-saved-deck")).toBeDisabled());
    });
  });
});
