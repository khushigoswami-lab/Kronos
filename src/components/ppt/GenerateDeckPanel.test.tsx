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

beforeEach(() => {
  // jsdom doesn't implement these — stub for the streaming path.
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GenerateDeckPanel", () => {
  it("renders the date picker, generate button, and a meeting-date label", () => {
    render(<GenerateDeckPanel />);

    // Label
    expect(screen.getByText(/meeting date/i)).toBeInTheDocument();

    // Generate button
    const button = screen.getByRole("button", { name: /auto generate ppt/i });
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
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
});
