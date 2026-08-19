/**
 * Smoke test for GenerateDeckPanel.
 *
 * Confirms the three contractual elements per the plan §MR-A UX layout:
 *   1. Date input that defaults to next Wednesday
 *   2. Auto Generate PPT button
 *   3. Progress display container that becomes populated when generating
 *
 * We avoid pinning specific date strings (the test would break weekly) — we
 * just assert the picker shows *some* date and the button is enabled.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { nextWednesday } from "date-fns";

import { GenerateDeckPanel } from "./GenerateDeckPanel";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: null }),
}));

/** Default GET /api/ppt/auto-generate response used unless a test overrides fetch. */
function mockSeatingStatusFetch(body: { seatingOrder: boolean; members?: unknown[] }) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ members: [], ...body }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

beforeEach(() => {
  // jsdom doesn't implement these — stub for the streaming path.
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  // The panel fetches seating-order status on mount (GET, not the POST
  // generate call) — stub a benign default so tests that don't care about
  // it don't hit a real network call from jsdom.
  mockSeatingStatusFetch({ seatingOrder: false });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GenerateDeckPanel", () => {
  it("renders the date picker, PPT type select, generate button, and labels", () => {
    render(<GenerateDeckPanel />);

    // Label
    expect(screen.getByText(/meeting date/i)).toBeInTheDocument();
    expect(screen.getByText(/ppt type/i)).toBeInTheDocument();
    expect(screen.getByText("Default Meeting Sequence PPT")).toBeInTheDocument();

    // Generate button
    const button = screen.getByRole("button", { name: /auto generate ppt/i });
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
  });

  it("accepts a locked meeting date without changing the default slide-manager contract", () => {
    render(<GenerateDeckPanel meetingDate="2026-08-26" onGenerated={vi.fn()} />);

    expect(screen.getByText("26-Aug-2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /26-Aug-2026/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /auto generate ppt/i }),
    ).not.toBeDisabled();
  });

  it("defaults the date picker to next Wednesday (formatted DD-MMM-YYYY)", () => {
    // We compute next Wednesday locally with the same library the component
    // uses, then assert the formatted string is rendered. This keeps the
    // test stable across days of the week.
    const d: Date = nextWednesday(new Date());
    const MONTH_SHORT = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    const expected = `${String(d.getDate()).padStart(2, "0")}-${MONTH_SHORT[d.getMonth()]}-${d.getFullYear()}`;

    render(<GenerateDeckPanel />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("shows the streaming status line once generate is clicked", async () => {
    // Mock fetch with a stream we control so the panel reaches the
    // "rendering" phase and renders its progress line.
    let resolveChunk: () => void = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Wait for the test to release the chunk so we can observe
        // the in-flight UI state.
        new Promise<void>((r) => (resolveChunk = r)).then(() => {
          controller.enqueue(new Uint8Array([1, 2, 3, 4]));
          controller.close();
        });
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Length": "4" },
      }),
    );

    render(<GenerateDeckPanel />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    await waitFor(() => {
      expect(screen.getByTestId("generate-status-line")).toBeInTheDocument();
    });

    // Drain the stream so the test doesn't leave a pending promise.
    resolveChunk();
  });

  it("passes the default deck type through when generating", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url).endsWith("/api/ppt/auto-generate") && init?.method === "POST") {
          return new Response(new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array([1]));
              controller.close();
            },
          }), {
            status: 200,
            headers: { "Content-Length": "1" },
          });
        }
        return new Response(JSON.stringify({ seatingOrder: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );

    const onGenerated = vi.fn();
    render(<GenerateDeckPanel meetingDate="2026-08-26" onGenerated={onGenerated} />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));

    await waitFor(() => {
      expect(onGenerated).toHaveBeenCalledTimes(1);
    });

    const generateCall = fetchSpy.mock.calls.find(
      ([url, init]) => String(url).endsWith("/api/ppt/auto-generate") && init?.method === "POST",
    );
    expect(generateCall).toBeTruthy();
    const body = JSON.parse(generateCall![1]!.body as string);
    expect(body).toMatchObject({
      meetingDate: "26 August 2026",
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });
  });
});

describe("GenerateDeckPanel — seating order status", () => {
  it("shows a 'Seating order applied' badge when the backend reports seatingOrder: true", async () => {
    mockSeatingStatusFetch({ seatingOrder: true, members: [{}, {}, {}] });
    render(<GenerateDeckPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("seating-order-status")).toHaveTextContent(
        /seating order applied/i,
      );
    });
  });

  it("shows a 'no seating order' warning badge when the backend reports seatingOrder: false", async () => {
    mockSeatingStatusFetch({ seatingOrder: false });
    render(<GenerateDeckPanel />);

    await waitFor(() => {
      expect(screen.getByTestId("seating-order-status")).toHaveTextContent(
        /no seating order/i,
      );
    });
  });

  it("renders no badge (and doesn't crash) when the status fetch fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    render(<GenerateDeckPanel />);

    // Give the effect a tick to run and settle into its failure state.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /auto generate ppt/i })).toBeInTheDocument();
    });
    expect(screen.queryByTestId("seating-order-status")).toBeNull();
  });
});
