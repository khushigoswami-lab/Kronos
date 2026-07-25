import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { chapter: { updateMany: vi.fn() } },
}));

import { prisma } from "@/lib/prisma";

function makeRequest(apiKey?: string): NextRequest {
  return new NextRequest("http://localhost/api/internal/subscription-renewals", {
    method: "POST",
    headers: apiKey ? { "x-api-key": apiKey } : {},
  });
}

describe("POST /api/internal/subscription-renewals", () => {
  beforeEach(() => {
    vi.stubEnv("WORKER_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  test("rejects requests without the correct api key", async () => {
    const { POST } = await import("../route");
    const response = await POST(makeRequest("wrong-key"));
    expect(response.status).toBe(401);
  });

  test("marks chapters past their renewal date as overdue, idempotently", async () => {
    (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 3 });
    const { POST } = await import("../route");
    const response = await POST(makeRequest("test-key"));
    expect(response.status).toBe(200);
    expect((await response.json()).data.markedOverdue).toBe(3);

    const callArgs = (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.where.renewalPaymentFailedAt).toBeNull();
    expect(callArgs.where.subscriptionRenewalDate.lt).toBeInstanceOf(Date);
    expect(callArgs.data.renewalPaymentFailedAt).toBeInstanceOf(Date);
  });

  test("never marks the production Kronos chapter overdue, even belt-and-suspenders", async () => {
    // Kronos is grandfathered with subscriptionRenewalDate in 2099, so the
    // date filter alone would already exclude it in practice. This test
    // verifies the independent, explicit slug guard that protects Kronos
    // even if its subscriptionRenewalDate were ever misconfigured.
    (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 0 });
    const { POST } = await import("../route");
    await POST(makeRequest("test-key"));

    const callArgs = (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.where.slug).toEqual({ not: "kronos" });
  });
});
