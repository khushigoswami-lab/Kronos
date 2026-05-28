import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, renderHook } from "@testing-library/react";
import { PeriodTransitionBanner } from "../PeriodTransitionBanner";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";

describe("PeriodTransitionBanner", () => {
  it("renders the previous and current period ranges", () => {
    render(
      <PeriodTransitionBanner
        previousPeriod="2026-05"
        currentPeriod="2026-06"
        onViewPast={() => {}}
        onDismiss={() => {}}
      />,
    );
    const banner = screen.getByTestId("period-transition-banner");
    expect(banner).toHaveTextContent(/Scoring period rolled over/);
    expect(banner).toHaveTextContent(/Dec '25 – May '26 is complete/);
    expect(banner).toHaveTextContent(/Jan '26 – Jun '26/);
  });

  it('ARIA role="status" for screen reader announcement', () => {
    render(
      <PeriodTransitionBanner
        previousPeriod="2026-05"
        currentPeriod="2026-06"
        onViewPast={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByTestId("period-transition-banner")).toHaveAttribute("role", "status");
  });

  it("clicking View past calls onViewPast", () => {
    const onViewPast = vi.fn();
    render(
      <PeriodTransitionBanner
        previousPeriod="2026-05"
        currentPeriod="2026-06"
        onViewPast={onViewPast}
        onDismiss={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("period-transition-view-past"));
    expect(onViewPast).toHaveBeenCalled();
  });

  it("clicking Dismiss calls onDismiss", () => {
    const onDismiss = vi.fn();
    render(
      <PeriodTransitionBanner
        previousPeriod="2026-05"
        currentPeriod="2026-06"
        onViewPast={() => {}}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByTestId("period-transition-dismiss"));
    expect(onDismiss).toHaveBeenCalled();
  });
});

describe("usePeriodTransition", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("on first visit: silently seeds localStorage, does NOT show banner", () => {
    const { result } = renderHook(() => usePeriodTransition("2026-06"));
    expect(result.current.shouldShow).toBe(false);
    expect(result.current.previousPeriod).toBeNull();
    expect(window.localStorage.getItem("scorecard-last-seen-period")).toBe("2026-06");
  });

  it("when stored period differs from current: shows banner with previous", () => {
    window.localStorage.setItem("scorecard-last-seen-period", "2026-05");
    window.localStorage.setItem("scorecard-last-seen-period-ts", Date.now().toString());

    const { result } = renderHook(() => usePeriodTransition("2026-06"));

    expect(result.current.shouldShow).toBe(true);
    expect(result.current.previousPeriod).toBe("2026-05");
  });

  it("dismiss(): updates localStorage to current and hides banner", () => {
    window.localStorage.setItem("scorecard-last-seen-period", "2026-05");
    window.localStorage.setItem("scorecard-last-seen-period-ts", Date.now().toString());

    const { result } = renderHook(() => usePeriodTransition("2026-06"));
    expect(result.current.shouldShow).toBe(true);

    act(() => {
      result.current.dismiss();
    });

    expect(result.current.shouldShow).toBe(false);
    expect(window.localStorage.getItem("scorecard-last-seen-period")).toBe("2026-06");
  });

  it("stored period older than 14 days is treated as expired (no banner)", () => {
    const fifteenDaysAgo = Date.now() - 15 * 24 * 60 * 60 * 1000;
    window.localStorage.setItem("scorecard-last-seen-period", "2026-05");
    window.localStorage.setItem("scorecard-last-seen-period-ts", fifteenDaysAgo.toString());

    const { result } = renderHook(() => usePeriodTransition("2026-06"));

    expect(result.current.shouldShow).toBe(false);
    // Fresh baseline written.
    expect(window.localStorage.getItem("scorecard-last-seen-period")).toBe("2026-06");
  });
});
