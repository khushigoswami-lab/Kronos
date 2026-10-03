import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemberImprovementModal } from "./MemberImprovementModal";
import type { TrafficLightMember } from "./TrafficLightsTable";

const stubDashboardSpy = vi.fn();

vi.mock("@/components/members/LiveImprovementDashboard", () => ({
  LiveImprovementDashboard: (props: any) => {
    stubDashboardSpy(props);
    return (
      <div data-testid="stub-dashboard" data-score={props.monthlyScore?.totalScore}>
        <span>Dashboard Score: {props.monthlyScore?.totalScore}</span>
        <span>Month: {props.monthlyScore?.month}</span>
      </div>
    );
  },
}));

// Provide mocks for old implementation's hooks so running against old code exposes regressions
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1" }),
}));

vi.mock("@/hooks/useMembers", () => ({
  useMember: () => ({
    data: {
      data: {
        monthlyScores: [
          {
            id: "score-latest",
            month: "2026-11",
            totalScore: 90,
            colorStatus: "green",
            attendanceScore: 10,
            attendanceRate: 100,
            oneToOneScore: 20,
            oneToOnePerWeek: 1.0,
            ceuScore: 10,
            ceuPerWeek: 1.5,
            referralScore: 20,
            referralsPerWeek: 2.0,
            tyfcbScore: 5,
            tyfcbRatio: 3.0,
            tyfcbValue: 99999,
            visitorScore: 20,
            visitorCount: 3,
            sponsorScore: 5,
            sponsorCount: 1,
            calculatedAt: "2026-11-01",
            scoringRulesVersion: "1.0",
          },
        ],
      },
    },
    isLoading: false,
    error: null,
  }),
}));

function createMemberRow(overrides: Partial<TrafficLightMember> = {}): TrafficLightMember {
  return {
    rank: 1,
    memberId: "m1",
    memberName: "John Doe",
    company: "Acme Corp",
    totalScore: 85,
    colorStatus: "green",
    meetingsInPeriod: 26,
    metrics: {
      attendance: { rate: 100, rawValue: 100, score: 10, maxScore: 10, color: "green" },
      oneToOne: { perWeek: 1.0, rawValue: 1.0, score: 20, maxScore: 20, color: "green" },
      ceu: { perWeek: 1.5, rawValue: 1.5, score: 10, maxScore: 10, color: "green" },
      referral: { perWeek: 2.0, rawValue: 2.0, score: 20, maxScore: 25, color: "green" },
      tyfcb: {
        ratio: 3.0,
        rawValue: 3.0,
        score: 5,
        maxScore: 5,
        color: "green",
        tyfcbValue: 25000,
        membershipFee: 500,
        currency: "USD",
      },
      visitor: { count: 2, rawValue: 2, score: 15, maxScore: 25, color: "amber" },
      sponsor: { count: 1, rawValue: 1, score: 5, maxScore: 5, color: "green" },
    },
    ...overrides,
  };
}

describe("MemberImprovementModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Oct row85 remains85 despite unrelated latest/projection90", () => {
    const row = createMemberRow({ memberId: "m1", totalScore: 85 });

    // Note: Cast props if old interface lacks score/periodMonth
    render(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={row}
        periodMonth="2026-10"
        open={true}
        onClose={vi.fn()}
      />
    );

    expect(stubDashboardSpy).toHaveBeenCalled();
    const lastCall = stubDashboardSpy.mock.calls.at(-1)?.[0];
    expect(lastCall.monthlyScore.totalScore).toBe(85);
    expect(lastCall.monthlyScore.month).toBe("2026-10");
    expect(screen.getByTestId("stub-dashboard")).toHaveAttribute("data-score", "85");
    expect(screen.queryByText(/Dashboard Score: 90/i)).toBeNull();
  });

  it("past/current/projected prop changes track matching row/window", () => {
    const rowPast = createMemberRow({ memberId: "m1", totalScore: 70 });
    const rowCurrent = createMemberRow({ memberId: "m1", totalScore: 85 });
    const rowProjected = createMemberRow({ memberId: "m1", totalScore: 92 });

    const { rerender } = render(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={rowPast}
        periodMonth="2026-09"
        open={true}
        onClose={vi.fn()}
      />
    );

    let delivered = stubDashboardSpy.mock.calls.at(-1)?.[0];
    expect(delivered.monthlyScore.totalScore).toBe(70);
    expect(delivered.monthlyScore.month).toBe("2026-09");

    rerender(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={rowCurrent}
        periodMonth="2026-10"
        open={true}
        onClose={vi.fn()}
      />
    );

    delivered = stubDashboardSpy.mock.calls.at(-1)?.[0];
    expect(delivered.monthlyScore.totalScore).toBe(85);
    expect(delivered.monthlyScore.month).toBe("2026-10");

    rerender(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={rowProjected}
        periodMonth="2026-11"
        open={true}
        onClose={vi.fn()}
      />
    );

    delivered = stubDashboardSpy.mock.calls.at(-1)?.[0];
    expect(delivered.monthlyScore.totalScore).toBe(92);
    expect(delivered.monthlyScore.month).toBe("2026-11");
  });

  it("missing row and foreign member row never display a score", () => {
    const { rerender } = render(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={null}
        periodMonth="2026-10"
        open={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByTestId("stub-dashboard")).toBeNull();
    expect(screen.getByText(/no score available for the selected period/i)).toBeInTheDocument();

    stubDashboardSpy.mockClear();

    // Foreign member row with memberId "m2" while modal memberId is "m1"
    const foreignRow = createMemberRow({ memberId: "m2", totalScore: 85 });
    rerender(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={foreignRow}
        periodMonth="2026-10"
        open={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByTestId("stub-dashboard")).toBeNull();
    expect(screen.getByText(/no score available for the selected period/i)).toBeInTheDocument();
  });

  it("raw metric, TYFCB, and meeting data preserved in adapter delivered props", () => {
    const detailedRow = createMemberRow({
      memberId: "m1",
      totalScore: 95,
      colorStatus: "green",
      meetingsInPeriod: 24,
      metrics: {
        attendance: { rate: 92.5, rawValue: 92.5, score: 10, maxScore: 10, color: "green" },
        oneToOne: { perWeek: 1.25, rawValue: 1.25, score: 20, maxScore: 20, color: "green" },
        ceu: { perWeek: 2.2, rawValue: 2.2, score: 10, maxScore: 10, color: "green" },
        referral: { perWeek: 1.8, rawValue: 1.8, score: 20, maxScore: 25, color: "green" },
        tyfcb: {
          ratio: 3.5,
          rawValue: 3.5,
          score: 5,
          maxScore: 5,
          color: "green",
          tyfcbValue: 50000,
          membershipFee: 1000,
          currency: "INR",
        },
        visitor: { count: 3, rawValue: 3, score: 15, maxScore: 25, color: "amber" },
        sponsor: { count: 2, rawValue: 2, score: 5, maxScore: 5, color: "green" },
      },
    });

    render(
      <MemberImprovementModal
        memberId="m1"
        memberName="John Doe"
        company="Acme Corp"
        rank={1}
        score={detailedRow}
        periodMonth="2026-10"
        open={true}
        onClose={vi.fn()}
      />
    );

    expect(stubDashboardSpy).toHaveBeenCalled();
    const lastCall = stubDashboardSpy.mock.calls.at(-1);
    if (!lastCall) throw new Error("Expected the improvement dashboard to render");
    const { monthlyScore } = lastCall[0];

    expect(monthlyScore.month).toBe("2026-10");
    expect(monthlyScore.totalScore).toBe(95);
    expect(monthlyScore.colorStatus).toBe("green");
    expect(monthlyScore.meetingsInPeriod).toBe(24);

    // 7 raw and score metric fields
    expect(monthlyScore.attendanceRate).toBe(92.5);
    expect(monthlyScore.attendanceScore).toBe(10);
    expect(monthlyScore.oneToOnePerWeek).toBe(1.25);
    expect(monthlyScore.oneToOneScore).toBe(20);
    expect(monthlyScore.ceuPerWeek).toBe(2.2);
    expect(monthlyScore.ceuScore).toBe(10);
    expect(monthlyScore.referralsPerWeek).toBe(1.8);
    expect(monthlyScore.referralScore).toBe(20);
    expect(monthlyScore.tyfcbRatio).toBe(3.5);
    expect(monthlyScore.tyfcbScore).toBe(5);
    expect(monthlyScore.visitorCount).toBe(3);
    expect(monthlyScore.visitorScore).toBe(15);
    expect(monthlyScore.sponsorCount).toBe(2);
    expect(monthlyScore.sponsorScore).toBe(5);

    // TYFCB & chapter financial fields
    expect(monthlyScore.tyfcbValue).toBe(50000);
    expect(monthlyScore.membershipFee).toBe(1000);
    expect(monthlyScore.currency).toBe("INR");
  });

  it("retains name, company, rank, and close behavior", () => {
    const onClose = vi.fn();
    render(
      <MemberImprovementModal
        memberId="m1"
        memberName="Alice Smith"
        company="Acme Global"
        rank={3}
        score={createMemberRow({ memberId: "m1" })}
        periodMonth="2026-10"
        open={true}
        onClose={onClose}
      />
    );

    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Acme Global")).toBeInTheDocument();
    expect(screen.getByText("Rank #3")).toBeInTheDocument();

    const closeButton = screen.getByRole("button", { name: /close/i });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalled();
  });
});
