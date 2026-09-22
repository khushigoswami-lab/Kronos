import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn() },
    chapterModuleSubscription: { upsert: vi.fn() },
    chapter: { update: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));

vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import { seedActiveModuleSubscriptions } from "../seed-active-modules";

describe("seedActiveModuleSubscriptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("subscribes the chapter to every ACTIVE module for the platform tenure", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1" },
      { id: "m2" },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const count = await seedActiveModuleSubscriptions(prisma, "ch-new");

    expect(count).toBe(2);
    expect(prisma.chapterModuleSubscription.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.chapter.update).toHaveBeenCalledWith({
      where: { id: "ch-new" },
      data: { subscriptionRenewalDate: expect.any(Date) },
    });
  });

  it("returns 0 when no active modules exist", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);

    await expect(seedActiveModuleSubscriptions(prisma, "ch-new")).resolves.toBe(0);
    expect(prisma.chapterModuleSubscription.upsert).not.toHaveBeenCalled();
  });
});
