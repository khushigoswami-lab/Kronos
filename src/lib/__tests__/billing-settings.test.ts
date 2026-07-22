import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: { platformSettings: { upsert: vi.fn() } },
}));

import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "../billing-settings";

beforeEach(() => vi.clearAllMocks());

describe("getPlatformSettings", () => {
  it("upserts the singleton row and returns it", async () => {
    const row = {
      id: "singleton",
      tenureMonths: 6,
      gracePeriodDays: 2,
      updatedAt: new Date("2026-01-01"),
      updatedBy: null,
    };
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(row);

    const result = await getPlatformSettings();

    expect(result).toEqual(row);
    expect(prisma.platformSettings.upsert).toHaveBeenCalledWith({
      where: { id: "singleton" },
      create: { id: "singleton" },
      update: {},
    });
  });
});
