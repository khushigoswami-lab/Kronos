import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  onboardingActor: vi.fn(),
  createPurchaseQuote: vi.fn(),
  purchaseErrorResponse: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/billing/onboarding-session", () => ({
  onboardingActor: mocks.onboardingActor,
}));
vi.mock("@/lib/billing/purchase-service", () => ({
  createPurchaseQuote: mocks.createPurchaseQuote,
}));
vi.mock("@/lib/billing/purchase-actor", () => ({
  purchaseErrorResponse: mocks.purchaseErrorResponse,
}));

import { POST } from "../route";

function makeRequest(body: Record<string, unknown> = { moduleKeys: ["ppt"] }): NextRequest {
  return new NextRequest("http://localhost/api/public/signup/quote", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/public/signup/quote", () => {
  afterEach(() => vi.clearAllMocks());

  test("returns error response without creating quote when onboardingActor rejects", async () => {
    mocks.onboardingActor.mockRejectedValue({ status: 401, message: "Invalid onboarding session" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ success: false, error: error.message }, { status: error.status }),
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ success: false, error: "Invalid onboarding session" });
    expect(mocks.createPurchaseQuote).not.toHaveBeenCalled();
  });

  test("creates a purchase quote for a valid onboarding actor", async () => {
    const actor = { chapterId: "chapter-1", actorUserId: "user-1", customerEmail: "owner@example.test" };
    const quote = { id: "quote-1", totalPaise: 50000, lines: [{ key: "ppt", payablePaise: 50000 }] };
    mocks.onboardingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockResolvedValue(quote);

    const req = makeRequest({ moduleKeys: ["ppt"], voucherCode: "WELCOME10" });
    const response = await POST(req);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: quote });
    expect(mocks.onboardingActor).toHaveBeenCalledWith(req);
    expect(mocks.createPurchaseQuote).toHaveBeenCalledWith(expect.anything(), actor, {
      moduleKeys: ["ppt"],
      voucherCode: "WELCOME10",
    });
  });

  test("delegates createPurchaseQuote errors to purchaseErrorResponse", async () => {
    const actor = { chapterId: "chapter-1", actorUserId: "user-1", customerEmail: "owner@example.test" };
    mocks.onboardingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockRejectedValue({ status: 400, message: "Invalid voucher code" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ success: false, error: error.message }, { status: error.status }),
    );

    const response = await POST(makeRequest({ moduleKeys: ["ppt"], voucherCode: "BAD" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, error: "Invalid voucher code" });
  });
});
