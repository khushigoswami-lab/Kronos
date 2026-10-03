import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn() },
    chapterModuleSubscription: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    chapter: { update: vi.fn(), findUnique: vi.fn().mockResolvedValue({ isReferenceChapter: false }) },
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

  it("activates signup modules and creates inactive placeholders for addons", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    // ppt stays an addon even if purchasableAtSignup was left true in DB
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1", key: "traffic-lights", purchasableAtSignup: true },
      { id: "m2", key: "ppt", purchasableAtSignup: true },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.chapterModuleSubscription.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.chapterModuleSubscription.create).mockResolvedValue({} as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const result = await seedActiveModuleSubscriptions(prisma, "ch-new");

    expect(prisma.module.findMany).toHaveBeenCalledWith({
      where: { status: "ACTIVE", billingModel: "PER_MEMBER_PER_TENURE" },
      select: { id: true, key: true, purchasableAtSignup: true },
    });
    expect(result).toEqual({
      count: 1,
      keys: ["traffic-lights"],
    });
    expect(prisma.chapterModuleSubscription.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.chapterModuleSubscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          moduleId: "m2",
          status: "EXPIRED",
        }),
      }),
    );
  });

  it("does not overwrite an existing Presentation subscription row", async () => {
    vi.mocked(getPlatformSettings).mockResolvedValue({
      tenureMonths: 6,
    } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m2", key: "ppt", purchasableAtSignup: false },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.findUnique).mockResolvedValue({
      id: "sub-1",
      status: "ACTIVE",
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const result = await seedActiveModuleSubscriptions(prisma, "ch-new");

    expect(result.keys).toEqual([]);
    expect(prisma.chapterModuleSubscription.create).not.toHaveBeenCalled();
    expect(prisma.chapterModuleSubscription.upsert).not.toHaveBeenCalled();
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

  it("marks unpaid ACTIVE addons EXPIRED (inactive), never deletes", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([{ id: "ppt-id" }] as never);
    // findMany called with OR purchasableAtSignup / addon keys
    vi.mocked(prisma.chapterModuleSubscription.findMany).mockResolvedValue([
      { id: "sub-gifted", payments: [] },
      { id: "sub-paid", payments: [{ id: "pay-1" }] },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.update).mockResolvedValue({} as never);

    const deactivated = await revokeUnpaidAddonModuleSubscriptions(prisma, "ch-1");

    expect(deactivated).toBe(1);
    expect(prisma.chapterModuleSubscription.update).toHaveBeenCalledWith({
      where: { id: "sub-gifted" },
      data: { status: "EXPIRED" },
    });
    expect(prisma.chapterModuleSubscription.update).toHaveBeenCalledTimes(1);
  });
});
