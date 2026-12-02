import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  billingActor: vi.fn(),
  createPurchaseQuote: vi.fn(),
  purchaseErrorResponse: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/billing/purchase-actor", () => ({
  billingActor: mocks.billingActor,
  purchaseErrorResponse: mocks.purchaseErrorResponse,
}));
vi.mock("@/lib/billing/purchase-service", () => ({
  createPurchaseQuote: mocks.createPurchaseQuote,
}));

import { POST } from "../route";

function makeRequest(body: Record<string, unknown> = { moduleKeys: ["ppt"] }): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1/purchase-quote", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/chapters/[chapterId]/purchase-quote", () => {
  afterEach(() => vi.clearAllMocks());

  test("returns billing boundary denial without creating a quote", async () => {
    mocks.billingActor.mockRejectedValue({ status: 403, message: "Billing access denied" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ success: false, error: error.message }, { status: error.status }),
    );

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ success: false, error: "Billing access denied" });
    expect(mocks.createPurchaseQuote).not.toHaveBeenCalled();
  });

  test("creates a chapter purchase quote for an authorized billing actor", async () => {
    const actor = { chapterId: "chapter-1", actorUserId: "user-1", customerEmail: "admin@example.test" };
    const quote = { id: "quote-1", purchaseContext: "addon", totalPaise: 120000 };
    mocks.billingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockResolvedValue(quote);

    const response = await POST(
      makeRequest({ moduleKeys: ["ppt", "ppt-setup-service"], voucherCode: "CHAPTER10" }),
      { params: Promise.resolve({ chapterId: "chapter-1" }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: quote });
    expect(mocks.billingActor).toHaveBeenCalledWith("chapter-1");
    expect(mocks.createPurchaseQuote).toHaveBeenCalledWith(expect.anything(), actor, {
      moduleKeys: ["ppt", "ppt-setup-service"],
      voucherCode: "CHAPTER10",
    });
  });

  test("delegates createPurchaseQuote errors to purchaseErrorResponse", async () => {
    const actor = { chapterId: "chapter-1", actorUserId: "user-1", customerEmail: "admin@example.test" };
    mocks.billingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockRejectedValue({ status: 400, message: "Module already active" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ success: false, error: error.message }, { status: error.status }),
    );

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, error: "Module already active" });
  });
});
