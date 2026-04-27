// Tests for useDebouncedEffect — covers the autosave debounce semantics.
// We use vitest's fake timers because the hook's whole point is timing.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { render, fireEvent, screen, act } from "@testing-library/react";
import { useDebouncedEffect } from "./useDebouncedEffect";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function Harness({
  delay,
  onFire,
}: {
  delay: number;
  onFire: (value: string) => void;
}) {
  const [v, setV] = useState("a");
  useDebouncedEffect(v, delay, onFire);
  return (
    <button type="button" onClick={() => setV((x) => x + "b")}>
      bump:{v}
    </button>
  );
}

describe("useDebouncedEffect", () => {
  it("does not fire effect synchronously on mount", () => {
    const fn = vi.fn();
    render(<Harness delay={500} onFire={fn} />);
    expect(fn).not.toHaveBeenCalled();
  });

  it("fires effect after delayMs of stability", () => {
    const fn = vi.fn();
    render(<Harness delay={500} onFire={fn} />);

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith("a");
  });

  it("cancels pending fire when value changes mid-debounce", () => {
    const fn = vi.fn();
    render(<Harness delay={500} onFire={fn} />);

    // Type at 200ms — pending timer for "a" should be cancelled.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.click(screen.getByRole("button"));

    // Advance past the original 500ms boundary (300 more) — must NOT fire.
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(fn).not.toHaveBeenCalled();

    // Now wait the full debounce after the change.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith("ab");
  });

  it("debounce-then-pause-then-bump only fires the latest value once per pause", () => {
    const fn = vi.fn();
    render(<Harness delay={500} onFire={fn} />);

    // Pause: fires once for "a".
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fn).toHaveBeenCalledTimes(1);

    // Bump again — fires again for "ab".
    fireEvent.click(screen.getByRole("button"));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith("ab");
  });
});
