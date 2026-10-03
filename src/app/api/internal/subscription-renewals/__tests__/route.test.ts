import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformSettings: { findUnique: vi.fn() },
    chapterModuleSubscription: { updateMany: vi.fn() },
  },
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
    vi.clearAllMocks();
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
    expect(prisma.chapterModuleSubscription.updateMany).not.toHaveBeenCalled();
  });

  test("expires only non-reference recurring module subscriptions after configured grace", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-10-03T12:00:00.000Z").valueOf());
    (prisma.platformSettings.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ gracePeriodDays: 2 });
    (prisma.chapterModuleSubscription.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 3 });

    const { POST } = await import("../route");
    const response = await POST(makeRequest("test-key"));

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ expiredModules: 3 });
    expect(prisma.platformSettings.findUnique).toHaveBeenCalledWith({ where: { id: "singleton" } });
    expect(prisma.chapterModuleSubscription.updateMany).toHaveBeenCalledWith({
      where: {
        status: "ACTIVE",
        currentPeriodEnd: { lte: new Date("2026-10-01T12:00:00.000Z") },
        chapter: { isReferenceChapter: false },
        module: { billingModel: "PER_MEMBER_PER_TENURE" },
      },
      data: { status: "EXPIRED" },
    });
  });

  test("uses zero grace when no platform settings record exists", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-10-03T12:00:00.000Z").valueOf());
    (prisma.platformSettings.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.chapterModuleSubscription.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 0 });

    const { POST } = await import("../route");
    await POST(makeRequest("test-key"));

    const call = (prisma.chapterModuleSubscription.updateMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.where.currentPeriodEnd).toEqual({ lte: new Date("2026-10-03T12:00:00.000Z") });
  });
});
