import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GenerationElapsed, formatElapsed } from "../GenerationElapsed";

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [999, "0:00"],
    [5_000, "0:05"],
    [65_000, "1:05"],
    [600_000, "10:00"],
    [-50, "0:00"],
  ])("formats %i ms as %s", (ms, text) => {
    expect(formatElapsed(ms)).toBe(text);
  });
});

describe("GenerationElapsed", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] }));
  afterEach(() => vi.useRealTimers());

  it("counts up from when it appears and stops counting when removed", () => {
    const { unmount } = render(<GenerationElapsed />);
    expect(screen.getByText(/Elapsed 0:00/)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByText(/Elapsed 0:03/)).toBeInTheDocument();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("tells the user to keep the window open and shows no percentage", () => {
    render(<GenerationElapsed />);
    expect(screen.getByText(/Keep this window open/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+\s*%/);
  });

  it("is not an announcement region, so the ticking clock is not read out every second", () => {
    render(<GenerationElapsed />);
    expect(document.querySelector("[aria-live], [role=status]")).toBeNull();
  });
});
