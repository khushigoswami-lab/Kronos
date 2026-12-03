import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { SeatLimitStatus } from "@/lib/seat-limit";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("next-auth/react", () => ({
  signOut: mocks.signOut,
}));

import { SeatLimitPaymentGate } from "./SeatLimitPaymentGate";

const statusFixture: SeatLimitStatus = {
  chapterId: "chapter-42",
  chapterName: "Kronos Alpha",
  seatCeiling: 40,
  graceLimit: 43,
  activeMemberCount: 45,
  seatWarningActive: false,
  seatLimitExceeded: true,
  daysRemaining: 0,
  warningStartedAt: null,
  excessMembers: 5,
};

describe("SeatLimitPaymentGate", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders chapter seat limit, grace allowance, and active member count", () => {
    render(<SeatLimitPaymentGate status={statusFixture} />);

    expect(screen.getByText("Member Limit Exceeded")).toBeInTheDocument();
    expect(screen.getByText(/Kronos Alpha has exceeded its plan capacity/)).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("43")).toBeInTheDocument();
    expect(screen.getByText("45")).toBeInTheDocument();
  });

  it("navigates to onboarding purchase with chapterId and disables button on Upgrade & Pay Now", () => {
    render(<SeatLimitPaymentGate status={statusFixture} />);

    const upgradeButton = screen.getByRole("button", { name: /upgrade & pay now/i });
    expect(upgradeButton).not.toBeDisabled();

    fireEvent.click(upgradeButton);

    expect(mocks.push).toHaveBeenCalledWith("/onboarding/purchase?chapterId=chapter-42");
    expect(upgradeButton).toBeDisabled();
  });

  it("calls signOut with /login callbackUrl when Sign Out is clicked", () => {
    render(<SeatLimitPaymentGate status={statusFixture} />);

    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));

    expect(mocks.signOut).toHaveBeenCalledWith({ callbackUrl: "/login" });
  });
});
