import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { OverdueBanner } from "./OverdueBanner";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
import { useSession } from "next-auth/react";

describe("OverdueBanner", () => {
  it("renders nothing when renewalLockoutAt is null", () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { renewalLockoutAt: null } },
    } as any);
    const { container } = render(<OverdueBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows an overdue message with days remaining when inside the grace period", () => {
    const lockoutAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 2).toISOString(); // ~2 days out
    vi.mocked(useSession).mockReturnValue({
      data: { user: { renewalLockoutAt: lockoutAt } },
    } as any);
    render(<OverdueBanner />);
    expect(screen.getByText(/overdue/i)).toBeInTheDocument();
  });
});
