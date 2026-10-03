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

function makeRequest(body: Record<string, unknown> = { moduleKeys: ["core"] }): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1/renew", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/chapters/[chapterId]/renew", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns the billing boundary denial without creating a quote", async () => {
    mocks.billingActor.mockRejectedValue({ status: 403, message: "Billing access denied" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ success: false, error: error.message }, { status: error.status }),
    );

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });

    expect(response.status).toBe(403);
    expect(mocks.createPurchaseQuote).not.toHaveBeenCalled();
  });

  test("creates a renewal quote instead of extending a subscription before payment", async () => {
    const actor = { chapterId: "chapter-1", actorUserId: "user-1", customerEmail: "admin@example.test" };
    const quote = { id: "quote-1", purchaseContext: "renewal", totalPaise: 0 };
    mocks.billingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockResolvedValue(quote);

    const response = await POST(makeRequest({ moduleKeys: ["core"], purchaseContext: "addon" }), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: quote });
    expect(mocks.billingActor).toHaveBeenCalledWith("chapter-1");
    expect(mocks.createPurchaseQuote).toHaveBeenCalledWith(
      expect.anything(),
      actor,
      { moduleKeys: ["core"], purchaseContext: "renewal" },
    );
  });

  test("uses the actor returned for the requested chapter, including a Super Admin target", async () => {
    const actor = { chapterId: "chapter-9", actorUserId: "super-admin", customerEmail: "sa@example.test" };
    mocks.billingActor.mockResolvedValue(actor);
    mocks.createPurchaseQuote.mockResolvedValue({ id: "quote-9" });

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-9" }) });

    expect(response.status).toBe(200);
    expect(mocks.billingActor).toHaveBeenCalledWith("chapter-9");
    expect(mocks.createPurchaseQuote).toHaveBeenCalledWith(
      expect.anything(),
      actor,
      { moduleKeys: ["core"], purchaseContext: "renewal" },
    );
  });
});
