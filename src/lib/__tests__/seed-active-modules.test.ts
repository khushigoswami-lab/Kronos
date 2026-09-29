import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn() },
    chapterModuleSubscription: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    chapter: { update: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));

vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import {
  revokeUnpaidAddonModuleSubscriptions,
  seedActiveModuleSubscriptions,
} from "../seed-active-modules";

describe("seedActiveModuleSubscriptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("subscribes only purchasable-at-signup ACTIVE modules (never gifts Presentation)", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1", key: "traffic-lights" },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const result = await seedActiveModuleSubscriptions(prisma, "ch-new");

    expect(prisma.module.findMany).toHaveBeenCalledWith({
      where: { status: "ACTIVE", purchasableAtSignup: true },
      select: { id: true, key: true },
    });
    expect(result).toEqual({
      count: 1,
      keys: ["traffic-lights"],
    });
    expect(prisma.chapterModuleSubscription.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.chapter.update).toHaveBeenCalledWith({
      where: { id: "ch-new" },
      data: { subscriptionRenewalDate: expect.any(Date) },
    });
  });

  it("returns empty when no active modules exist", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);

    await expect(seedActiveModuleSubscriptions(prisma, "ch-new")).resolves.toEqual({
      count: 0,
      keys: [],
    });
    expect(prisma.chapterModuleSubscription.upsert).not.toHaveBeenCalled();
  });
});

describe("revokeUnpaidAddonModuleSubscriptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("cancels ACTIVE addon subs with no SUCCESS payment", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([{ id: "ppt-id" }] as never);
    vi.mocked(prisma.chapterModuleSubscription.findMany).mockResolvedValue([
      { id: "sub-gifted", payments: [] },
      { id: "sub-paid", payments: [{ id: "pay-1" }] },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.update).mockResolvedValue({} as never);

    const revoked = await revokeUnpaidAddonModuleSubscriptions(prisma, "ch-1");

    expect(revoked).toBe(1);
    expect(prisma.chapterModuleSubscription.update).toHaveBeenCalledWith({
      where: { id: "sub-gifted" },
      data: { status: "CANCELLED" },
    });
    expect(prisma.chapterModuleSubscription.update).toHaveBeenCalledTimes(1);
  });
});
