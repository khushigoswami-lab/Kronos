/**
 * R11 / M34 — EditHistoryBadge rendering rules.
 *
 * Pinned behaviours:
 *   - With both updatedAt + updatedBy: shows relative time + dot + name +
 *     Clock icon.
 *   - With updatedBy = null: shows relative time only (no dot, no name).
 *   - With updatedAt = null: returns null entirely.
 *   - Invalid updatedAt (NaN parse): returns null.
 *
 * Tooltip content is gated behind hover/focus by Radix; we only verify the
 * trigger here. The visible text + structural slots are enough to pin the
 * UX spec.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  EditHistoryBadge,
  formatRelative,
} from "@/components/slide-manager/EditHistoryBadge";
import { TooltipProvider } from "@/components/ui/tooltip";

function renderBadge(props: {
  updatedAt: string | null | undefined;
  updatedBy: string | null | undefined;
}) {
  return render(
    <TooltipProvider>
      <EditHistoryBadge {...props} />
    </TooltipProvider>,
  );
}

describe("R11 M34 — EditHistoryBadge", () => {
  it("renders relative time + name when both are present", () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const { container } = renderBadge({
      updatedAt: fiveMinAgo,
      updatedBy: "Sasha",
    });

    // Name appears in the rendered DOM.
    expect(screen.getByText("Sasha")).toBeInTheDocument();
    // Relative-time portion uses "Nm ago" format.
    expect(screen.getByText("5m ago")).toBeInTheDocument();
    // Clock icon is rendered (lucide renders an <svg>).
    expect(container.querySelector("svg")).not.toBeNull();
    // Dot separator between time + name (· U+00B7).
    expect(screen.getByText("·")).toBeInTheDocument();
  });

  it("hides dot + name when updatedBy is null", () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    renderBadge({ updatedAt: tenMinAgo, updatedBy: null });

    expect(screen.getByText("10m ago")).toBeInTheDocument();
    // No dot separator and no name span.
    expect(screen.queryByText("·")).toBeNull();
    expect(screen.queryByText("Sasha")).toBeNull();
  });

  it("returns null when updatedAt is missing", () => {
    const { container } = renderBadge({ updatedAt: null, updatedBy: "Sasha" });
    // No rendered chip at all — the component bails before any DOM output.
    expect(container.firstChild).toBeNull();
  });

  it("returns null when updatedAt is unparseable garbage", () => {
    const { container } = renderBadge({ updatedAt: "not-a-date", updatedBy: "Sasha" });
    expect(container.firstChild).toBeNull();
  });

  it("trims whitespace-only updatedBy down to time-only", () => {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    renderBadge({ updatedAt: oneHourAgo, updatedBy: "   " });
    expect(screen.queryByText("·")).toBeNull();
    expect(screen.getByText("1h ago")).toBeInTheDocument();
  });
});

describe("R11 M34 — formatRelative bucket boundaries", () => {
  const FIXED_NOW = new Date("2026-05-07T12:00:00.000Z");

  it("uses 'just now' under 60 seconds", () => {
    const ago = new Date(FIXED_NOW.getTime() - 30_000);
    expect(formatRelative(ago, FIXED_NOW)).toBe("just now");
  });

  it("uses Nm ago between 1m and 60m", () => {
    const ago = new Date(FIXED_NOW.getTime() - 12 * 60 * 1000);
    expect(formatRelative(ago, FIXED_NOW)).toBe("12m ago");
  });

  it("uses Nh ago between 1h and 24h", () => {
    const ago = new Date(FIXED_NOW.getTime() - 3 * 60 * 60 * 1000);
    expect(formatRelative(ago, FIXED_NOW)).toBe("3h ago");
  });

  it("uses Nd ago between 1d and 7d", () => {
    const ago = new Date(FIXED_NOW.getTime() - 4 * 24 * 60 * 60 * 1000);
    expect(formatRelative(ago, FIXED_NOW)).toBe("4d ago");
  });

  it("uses absolute date for >= 7d ago", () => {
    const ago = new Date(FIXED_NOW.getTime() - 30 * 24 * 60 * 60 * 1000);
    expect(formatRelative(ago, FIXED_NOW)).toMatch(/\d{4}/); // contains year
  });

  it("collapses negative skew to 'just now'", () => {
    const future = new Date(FIXED_NOW.getTime() + 5 * 60 * 1000);
    expect(formatRelative(future, FIXED_NOW)).toBe("just now");
  });
});
