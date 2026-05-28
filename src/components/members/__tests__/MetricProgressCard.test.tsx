import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MetricProgressCard } from "../LiveImprovementDashboard";
import type {
  ImprovementOpportunity,
  ThresholdStep,
  TierInfo,
} from "@/lib/utils/improvement-calculator";

const COLORS = {
  red: "#f44336",
  amber: "#ff9800",
  green: "#4caf50",
} as const;

function makeStep(overrides: Partial<ThresholdStep> = {}): ThresholdStep {
  return {
    targetValue: 1,
    targetScore: 1,
    pointsGain: 1,
    actionText: "Give 1 more referral",
    color: COLORS.red,
    colorName: "Red",
    ...overrides,
  };
}

function makeTier(overrides: Partial<TierInfo> = {}): TierInfo {
  return { minValue: 0, score: 0, color: COLORS.red, colorName: "Red", ...overrides };
}

function makeOpportunity(steps: ThresholdStep[]): ImprovementOpportunity {
  return {
    metricName: "referral",
    metricLabel: "Referrals",
    currentValue: 0,
    currentScore: 0,
    maxScore: 10,
    totalPointsAvailable: steps.reduce((sum, s) => sum + s.pointsGain, 0),
    steps,
    currentColor: COLORS.red,
    priorityScore: 0,
    allTiers: [
      makeTier({ minValue: 0, score: 0, colorName: "Grey" }),
      makeTier({ minValue: 1, score: 2 }),
      makeTier({ minValue: 2, score: 4, color: COLORS.amber, colorName: "Amber" }),
      makeTier({ minValue: 3, score: 6, color: COLORS.amber, colorName: "Amber" }),
      makeTier({ minValue: 4, score: 8, color: COLORS.green, colorName: "Green" }),
      makeTier({ minValue: 5, score: 10, color: COLORS.green, colorName: "Green" }),
    ],
    currentTierIndex: 0,
  };
}

describe("MetricProgressCard — expandable tiers", () => {
  it("renders only the first 3 steps when more than 3 exist", () => {
    const steps = [
      makeStep({ actionText: "Step 1", pointsGain: 1 }),
      makeStep({ actionText: "Step 2", pointsGain: 2 }),
      makeStep({ actionText: "Step 3", pointsGain: 3 }),
      makeStep({ actionText: "Step 4", pointsGain: 4 }),
      makeStep({ actionText: "Step 5", pointsGain: 5 }),
    ];

    render(<MetricProgressCard opportunity={makeOpportunity(steps)} meetingsInPeriod={26} />);

    // First 3 step rows are visible.
    expect(screen.getByText("Step 1")).toBeInTheDocument();
    expect(screen.getByText("Step 2")).toBeInTheDocument();
    expect(screen.getByText("Step 3")).toBeInTheDocument();

    // Steps 4 and 5 are inside a collapsed CollapsibleContent — Radix removes
    // collapsed content from the DOM, so they should not be queryable.
    expect(screen.queryByText("Step 4")).toBeNull();
    expect(screen.queryByText("Step 5")).toBeNull();
  });

  it('renders trigger with "View N more tiers" copy when collapsed and >3 steps exist', () => {
    const steps = [
      makeStep({ actionText: "Step 1" }),
      makeStep({ actionText: "Step 2" }),
      makeStep({ actionText: "Step 3" }),
      makeStep({ actionText: "Step 4" }),
      makeStep({ actionText: "Step 5" }),
    ];

    render(<MetricProgressCard opportunity={makeOpportunity(steps)} meetingsInPeriod={26} />);

    const trigger = screen.getByTestId("improvement-tiers-toggle");
    expect(trigger).toHaveTextContent(/View 2 more tiers/);
    expect(trigger).toHaveAttribute("data-state", "closed");
  });

  it('uses singular "tier" when exactly one hidden step exists', () => {
    const steps = [
      makeStep({ actionText: "Step 1" }),
      makeStep({ actionText: "Step 2" }),
      makeStep({ actionText: "Step 3" }),
      makeStep({ actionText: "Step 4" }),
    ];

    render(<MetricProgressCard opportunity={makeOpportunity(steps)} meetingsInPeriod={26} />);

    const trigger = screen.getByTestId("improvement-tiers-toggle");
    expect(trigger).toHaveTextContent(/View 1 more tier/);
    expect(trigger).not.toHaveTextContent(/View 1 more tiers/);
  });

  it('expands on click and flips trigger copy to "Show less"', () => {
    const steps = [
      makeStep({ actionText: "Step 1" }),
      makeStep({ actionText: "Step 2" }),
      makeStep({ actionText: "Step 3" }),
      makeStep({ actionText: "Step 4" }),
      makeStep({ actionText: "Step 5" }),
    ];

    render(<MetricProgressCard opportunity={makeOpportunity(steps)} meetingsInPeriod={26} />);

    const trigger = screen.getByTestId("improvement-tiers-toggle");
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("data-state", "open");
    expect(trigger).toHaveTextContent(/Show less/);

    // Steps 4 and 5 are now in the open CollapsibleContent.
    const content = screen.getByText("Step 4").closest("[data-slot=collapsible-content]");
    expect(content).toHaveAttribute("data-state", "open");
    expect(screen.getByText("Step 5")).toBeInTheDocument();
  });

  it("renders NO trigger when 3 or fewer steps exist", () => {
    const steps = [
      makeStep({ actionText: "Step 1" }),
      makeStep({ actionText: "Step 2" }),
      makeStep({ actionText: "Step 3" }),
    ];

    render(<MetricProgressCard opportunity={makeOpportunity(steps)} meetingsInPeriod={26} />);

    expect(screen.queryByTestId("improvement-tiers-toggle")).toBeNull();
    // All 3 steps still visible.
    expect(screen.getByText("Step 1")).toBeInTheDocument();
    expect(screen.getByText("Step 3")).toBeInTheDocument();
  });

  it("renders NO trigger when no steps exist (perfect score)", () => {
    render(<MetricProgressCard opportunity={makeOpportunity([])} meetingsInPeriod={26} />);

    expect(screen.queryByTestId("improvement-tiers-toggle")).toBeNull();
    expect(screen.queryByTestId("improvement-step-row")).toBeNull();
  });
});
