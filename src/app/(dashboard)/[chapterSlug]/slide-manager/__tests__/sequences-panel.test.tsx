import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { SequencesPanel } from "../SequencesPanel";

const CHAPTER_ID = "chapter-7";
const SEQUENCES_URL = `/api/chapters/${CHAPTER_ID}/ppt-sequences`;

// Display order: s1, s2, s3, s4. s2 and s4 are disabled.
const SLIDES = [
  { id: "s1", isEnabled: true },
  { id: "s2", isEnabled: false },
  { id: "s3", isEnabled: true },
  { id: "s4", isEnabled: false },
];

function deck(id: string, name: string, isDefault: boolean, ids: string[]) {
  return { id, name, deckType: "DEFAULT_MEETING_SEQUENCE", isDefault, orderedSlideDefinitionIds: ids };
}

let saved: ReturnType<typeof deck>[] = [];
let fetchSpy: ReturnType<typeof vi.spyOn>;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SequencesPanel chapterId={CHAPTER_ID} slides={SLIDES} />
    </QueryClientProvider>,
  );
}

function writeCalls(method: string) {
  return fetchSpy.mock.calls.filter(([, init]: [unknown, RequestInit?]) => init?.method === method);
}

beforeEach(() => {
  saved = [];
  toasts.success.mockReset();
  toasts.error.mockReset();
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") return jsonResponse({ data: { id: "new" } }, 201);
    if (init?.method === "PATCH") return jsonResponse({ data: { id: "patched" } });
    return jsonResponse({ data: saved });
  });
});

afterEach(() => vi.restoreAllMocks());

describe("SequencesPanel", () => {
  it("explains that saving keeps the whole slide order and disabled slides stay skipped", async () => {
    renderPanel();

    expect(
      await screen.findByText(
        "Saves the slide order. Disabled slides stay skipped until you enable them. Pick a saved deck when generating.",
      ),
    ).toBeInTheDocument();
  });

  it("saves every slide id in display order, including disabled slides", async () => {
    renderPanel();
    fireEvent.change(await screen.findByLabelText("Deck name"), { target: { value: "Weekly deck" } });
    fireEvent.click(screen.getByRole("button", { name: "Save current order" }));

    await waitFor(() => expect(writeCalls("POST")).toHaveLength(1));
    const [url, init] = writeCalls("POST")[0] as [string, RequestInit];
    expect(url).toBe(SEQUENCES_URL);
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Weekly deck",
      orderedSlideDefinitionIds: ["s1", "s2", "s3", "s4"],
    });
  });

  it("shows slide and enabled counts, a Default badge and Make default only for other decks", async () => {
    saved = [
      deck("d1", "Weekly deck", true, ["s1", "s2", "s3", "s4"]),
      deck("d2", "Short deck", false, ["s3", "s1"]),
    ];
    renderPanel();

    expect(await screen.findByText("4 slides, 2 enabled")).toBeInTheDocument();
    expect(screen.getByText("2 slides, 2 enabled")).toBeInTheDocument();
    expect(screen.getAllByText("Default")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Make default" })).toHaveLength(1);
  });

  it("counts a saved slide that no longer exists as a slide but not as enabled", async () => {
    saved = [deck("d1", "Old deck", false, ["s1", "gone"])];
    renderPanel();

    expect(await screen.findByText("2 slides, 1 enabled")).toBeInTheDocument();
  });

  it("makes a deck the default with a PATCH and refreshes the list", async () => {
    saved = [
      deck("d1", "Weekly deck", true, ["s1"]),
      deck("d2", "Short deck", false, ["s3"]),
    ];
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Make default" }));

    await waitFor(() => expect(writeCalls("PATCH")).toHaveLength(1));
    const [url, init] = writeCalls("PATCH")[0] as [string, RequestInit];
    expect(url).toBe(`${SEQUENCES_URL}/d2`);
    expect(JSON.parse(String(init.body))).toEqual({ isDefault: true });
    await waitFor(() => expect(toasts.success).toHaveBeenCalled());
  });
});
