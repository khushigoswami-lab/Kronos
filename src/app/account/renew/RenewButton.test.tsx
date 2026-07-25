import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RenewButton } from "./RenewButton";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

describe("RenewButton", () => {
  const push = vi.fn();
  const refresh = vi.fn();
  const update = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({ push, refresh } as any);
    vi.mocked(useSession).mockReturnValue({ update } as any);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { subscriptionRenewalDate: "2027-01-01T00:00:00.000Z" } }),
    }) as any;
  });

  it("calls update() with a truthy payload before navigating, so next-auth actually refreshes the JWT", async () => {
    render(<RenewButton chapterId="chapter-1" />);
    fireEvent.click(screen.getByRole("button", { name: /renew now/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/traffic-lights"));

    // next-auth@5's update() only triggers the server-side session POST
    // (trigger: "update") when called with a non-undefined argument — a
    // bare update() silently sends a GET instead and the JWT never
    // refreshes. This assertion is what would have caught that regression.
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).not.toBeUndefined();

    // update() must resolve before navigation, not fire-and-forget.
    const updateOrder = update.mock.invocationCallOrder[0];
    const pushOrder = push.mock.invocationCallOrder[0];
    expect(updateOrder).toBeLessThan(pushOrder);
  });
});
